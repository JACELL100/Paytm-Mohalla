"""Live mode & onboarding (docs/API_CONTRACT.md "Live mode & onboarding"): create a real shop or distributor,
geo helpers, the distributor scheme editor, "Start a pool", and the ops pool-engine trigger."""

from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core import clock
from ..core.auth import CurrentUser, current_user, distributor_or_ops, load_user, ops_user, require_role
from ..core.config import settings
from ..core.db import get_session
from ..models import Distributor, Pool, Profile, Scheme, Sku
from ..services import cache, live, nudges, onboarding, pool_engine, pools, schemes
from .me import distributor_dict, me_dict

router = APIRouter(tags=["live mode & onboarding"])
distributor_user = require_role("distributor")


class LatLng(BaseModel):
    lat: float
    lng: float


class MerchantOnboarding(BaseModel):
    shop_name: str = Field(max_length=200)
    owner_name: str = Field(max_length=200)
    category: str
    lang: str = "hi"
    lat: float
    lng: float
    area_name: str | None = Field(default=None, max_length=200)
    pincode: str | None = Field(default=None, max_length=10)
    phone: str | None = Field(default=None, max_length=40)
    consent: bool = False


class DistributorOnboarding(BaseModel):
    company_name: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=40)
    coverage_h3: list[str] | None = None
    center: LatLng | None = None
    radius_km: float | None = Field(default=None, ge=0.5, le=15)
    pincodes: list[str] | None = Field(default=None, max_length=30)  # PINs served; coverage is built from them
    categories: list[str] | None = None
    wallet_address: str | None = Field(default=None, max_length=60)


class SlabIn(BaseModel):
    min_cases: int
    disc_bps: int


class SchemeIn(BaseModel):
    sku_id: str
    case_price_paise: int | None = Field(default=None, ge=100, le=100_000_000)
    slabs: list[SlabIn]
    valid_from: date
    valid_to: date


class SchemePatch(BaseModel):
    sku_id: str | None = None
    case_price_paise: int | None = Field(default=None, ge=100, le=100_000_000)
    slabs: list[SlabIn] | None = None
    valid_from: date | None = None
    valid_to: date | None = None


class StartPoolIn(BaseModel):
    target_cases: int
    deadline_hours: float
    delivery_days: float = 2


# ------------------------------------------------------------------ onboarding
@router.get("/onboarding/options")
async def options(user: CurrentUser = Depends(current_user)):
    return {"demo_mode": settings.demo_mode,
            "ops_allowed": (not live.live()) or live.is_ops_email(user.profile.email),
            "min_pool_shops": settings.min_pool_shops, "shop_categories": onboarding.SHOP_CATEGORIES,
            "product_categories": onboarding.product_categories(), "default_center": onboarding.DEFAULT_CENTER}


@router.get("/geo/reverse")
async def geo_reverse(lat: float = Query(...), lng: float = Query(...), user: CurrentUser = Depends(current_user)):
    return await onboarding.reverse_geocode(lat, lng)


@router.get("/geo/pincode/{pincode}")
async def geo_pincode(pincode: str, user: CurrentUser = Depends(current_user)):
    """A 6-digit PIN -> centre, size (radius_km) and locality names (OSM Nominatim + India Post)."""
    return await onboarding.pincode_lookup(pincode)


@router.get("/geo/cells")
async def geo_cells(lat: float | None = None, lng: float | None = None, radius_km: float = Query(2.0, ge=0.5, le=15),
                    cells: str | None = None, pincodes: str | None = None, user: CurrentUser = Depends(current_user),
                    session: AsyncSession = Depends(get_session)):
    if cells:
        cs = onboarding.normalize_cells(cells.split(","))
    elif pincodes:
        cs = (await onboarding.cells_for_pincodes(pincodes.split(",")))[0]
    elif lat is not None and lng is not None:
        cs = onboarding.cells_within(lat, lng, radius_km)
    else:
        raise HTTPException(422, "Send lat & lng (+ radius_km), cells=a,b,c or pincodes=400059,400072")
    counts = await onboarding.merchants_per_cell(session, cs)
    return [onboarding.cell_dict(c, counts.get(c, 0)) for c in cs]


@router.post("/onboarding/merchant")
async def onboard_merchant(body: MerchantOnboarding, user: CurrentUser = Depends(current_user),
                           session: AsyncSession = Depends(get_session)):
    p = await session.get(Profile, user.profile.id)
    if p.role not in (None, "merchant"):
        raise HTTPException(409, f"This account is already set up as {p.role}")
    current = user.merchant if p.role == "merchant" else None
    is_new = current is None or current.is_simulated
    m = await onboarding.upsert_merchant(session, current, shop_name=body.shop_name, owner_name=body.owner_name,
                                         category=body.category, lang=body.lang, lat=body.lat, lng=body.lng,
                                         area_name=body.area_name, pincode=body.pincode)
    await onboarding.save_contact(session, m, body.phone, body.consent, m.lang)
    if is_new:  # a real first message on the soundbox card
        hi = (f"{nudges.first_name(m)} जी, Mohalla में स्वागत है! जब आपके इलाके का कोई distributor pool शुरू करेगा, "
              f"मैं आपको यहीं बताऊँगा।")
        en = (f"Welcome to Mohalla, {nudges.first_name_en(m)}! When a distributor near you starts a pool, "
              f"I'll tell you right here.")
        await nudges.create(session, m, "trust", hi, en, llm_ok=False)
    p.role, p.merchant_id, p.distributor_id, p.lang = "merchant", m.id, None, m.lang
    if not p.display_name:
        p.display_name = m.owner_name
    from ..services import delivery  # on-chain identity: wallet -> (merchant id, shop name); never phone/owner

    await delivery.register_on_onboarding(session, m)
    await session.commit()
    cache.invalidate_static()
    cache.invalidate_claimed()
    return me_dict(await load_user(session, p))


@router.post("/onboarding/distributor")
async def onboard_distributor(body: DistributorOnboarding, user: CurrentUser = Depends(current_user),
                              session: AsyncSession = Depends(get_session)):
    p = await session.get(Profile, user.profile.id)
    if p.role not in (None, "distributor"):
        raise HTTPException(409, f"This account is already set up as {p.role}")
    current = user.distributor if p.role == "distributor" else None
    if current is not None and current.is_simulated:
        current = None  # a demo-linked profile registers its own real company
    cover = await onboarding.coverage_from(body.coverage_h3, body.center.model_dump() if body.center else None,
                                           body.radius_km, body.pincodes)
    d = await onboarding.upsert_distributor(session, current, company_name=body.company_name, phone=body.phone,
                                            coverage=cover, categories=body.categories,
                                            wallet_address=body.wallet_address, create=True, pincodes=body.pincodes)
    p.role, p.distributor_id, p.merchant_id = "distributor", d.id, None
    if not p.display_name:
        p.display_name = d.name
    await session.commit()
    cache.invalidate_static()
    return me_dict(await load_user(session, p))


# ------------------------------------------------------------------ distributor profile
async def _profile(session: AsyncSession, d: Distributor) -> dict:
    cells = list(d.coverage_h3 or [])
    counts = await onboarding.merchants_per_cell(session, cells)
    return {"distributor": distributor_dict(d), "coverage": [onboarding.cell_dict(c, counts.get(c, 0)) for c in cells]}


@router.get("/d/profile")
async def d_profile(user: CurrentUser = Depends(distributor_user), session: AsyncSession = Depends(get_session)):
    return await _profile(session, user.distributor)


@router.patch("/d/profile")
async def d_profile_patch(body: DistributorOnboarding, user: CurrentUser = Depends(distributor_user),
                          session: AsyncSession = Depends(get_session)):
    d = await session.get(Distributor, user.distributor.id)
    if d.is_simulated and live.live():
        raise HTTPException(409, "The sandbox distributor can't be edited in live mode")
    cover = await onboarding.coverage_from(body.coverage_h3, body.center.model_dump() if body.center else None,
                                           body.radius_km, body.pincodes)
    d = await onboarding.upsert_distributor(session, d if not d.is_simulated else None, company_name=body.company_name,
                                            phone=body.phone, coverage=cover, categories=body.categories,
                                            wallet_address=body.wallet_address, create=False, pincodes=body.pincodes)
    await session.commit()
    cache.invalidate_static()
    return await _profile(session, d)


# ------------------------------------------------------------------ schemes
def _dist(user: CurrentUser) -> Distributor | None:
    return user.distributor if user.role == "distributor" else None


async def _sku(session: AsyncSession, sku_id: str) -> Sku:
    import uuid

    try:
        s = await session.get(Sku, uuid.UUID(sku_id))
    except ValueError:
        s = None
    if s is None:
        raise HTTPException(404, "Item not found in the catalogue")
    return s


@router.get("/d/catalogue")
async def catalogue(user: CurrentUser = Depends(distributor_or_ops), session: AsyncSession = Depends(get_session)):
    st = await cache.static(session)
    return [schemes.catalogue_sku(s) for s in sorted(st.skus.values(), key=lambda s: (s.category, s.name))]


@router.get("/d/schemes")
async def list_schemes(user: CurrentUser = Depends(distributor_or_ops), session: AsyncSession = Depends(get_session)):
    q = select(Scheme).join(Distributor, Distributor.id == Scheme.distributor_id).where(live.real_distributors())
    if (d := _dist(user)) is not None:
        q = q.where(Scheme.distributor_id == d.id)
    return await schemes.serialize(session, list((await session.execute(q)).scalars()))


@router.post("/d/schemes")
async def create_scheme(body: SchemeIn, user: CurrentUser = Depends(distributor_user),
                        session: AsyncSession = Depends(get_session)):
    sku = await _sku(session, body.sku_id)
    slabs = schemes.validate_slabs([s.model_dump() for s in body.slabs])
    schemes.validate_dates(body.valid_from, body.valid_to)
    s = Scheme(distributor_id=user.distributor.id, sku_id=sku.id, slabs=slabs, valid_from=body.valid_from,
               valid_to=body.valid_to, case_price_paise=body.case_price_paise)
    session.add(s)
    await session.commit()
    cache.invalidate_static()
    return (await schemes.serialize(session, [s]))[0]


@router.patch("/d/schemes/{scheme_id}")
async def patch_scheme(scheme_id: str, body: SchemePatch, user: CurrentUser = Depends(distributor_user),
                       session: AsyncSession = Depends(get_session)):
    s = await schemes.get_own(session, scheme_id, user.distributor)
    if body.sku_id is not None:
        s.sku_id = (await _sku(session, body.sku_id)).id
    if body.slabs is not None:
        s.slabs = schemes.validate_slabs([x.model_dump() for x in body.slabs])
    if "case_price_paise" in body.model_fields_set:
        s.case_price_paise = body.case_price_paise
    if body.valid_from is not None:
        s.valid_from = body.valid_from
    if body.valid_to is not None:
        s.valid_to = body.valid_to
    if body.valid_from is not None or body.valid_to is not None:
        schemes.validate_dates(s.valid_from, s.valid_to)
    await session.commit()
    cache.invalidate_static()
    return (await schemes.serialize(session, [s]))[0]


@router.delete("/d/schemes/{scheme_id}")
async def delete_scheme(scheme_id: str, user: CurrentUser = Depends(distributor_user),
                        session: AsyncSession = Depends(get_session)):
    s = await schemes.get_own(session, scheme_id, user.distributor)
    used = (await session.execute(select(Pool.status).where(Pool.scheme_id == s.id))).scalars().all()
    if "open" in used:
        raise HTTPException(409, "This scheme has an open pool. Wait until it closes.")
    if used:  # past pools point at it: archive instead
        y = clock.today() - timedelta(days=1)
        s.valid_to = y
        s.valid_from = min(s.valid_from, y)
    else:
        await session.delete(s)
    await session.commit()
    cache.invalidate_static()
    return {"ok": True}


@router.get("/d/schemes/{scheme_id}/reach")
async def scheme_reach(scheme_id: str, user: CurrentUser = Depends(distributor_user),
                       session: AsyncSession = Depends(get_session)):
    return await schemes.reach(session, await schemes.get_own(session, scheme_id, user.distributor))


@router.post("/d/schemes/{scheme_id}/start-pool")
async def start_pool(scheme_id: str, body: StartPoolIn, user: CurrentUser = Depends(distributor_user),
                     session: AsyncSession = Depends(get_session)):
    s = await schemes.get_own(session, scheme_id, user.distributor)
    p, invited = await schemes.start_pool(session, s, target_cases=body.target_cases,
                                          deadline_hours=body.deadline_hours, delivery_days=body.delivery_days)
    views = await pools.load_views(session, Pool.id == p.id)
    return {"pool": (await pools.serialize_many(session, views, viewer=False))[0], "invited": invited}


# ------------------------------------------------------------------ ops
@router.post("/ops/run-pool-engine")
async def ops_run_engine(user: CurrentUser = Depends(ops_user), session: AsyncSession = Depends(get_session)):
    created = await pool_engine.run(session)
    views = await pools.load_views(session, Pool.id.in_([p.id for p in created])) if created else []
    return {"created": await pools.serialize_many(session, views, viewer=False)}
