"""Real onboarding (live mode): create a shop or a distributor from a signed-in Supabase user.

Wallets are HD-derived like the seed (app/chain/wallets.py):
  merchants     wallet_index = max(existing merchant index) + 1   (seed uses 101..400; stays below 10000)
  distributors  wallet_index = max(existing distributor index) + 1 (seed uses 10000..)
Location: browser geolocation or a map pin -> H3 res-7 / res-8 cells; area name from OpenStreetMap Nominatim
(reverse geocoding, proper User-Agent, cached, graceful fallback when offline or rate limited).
Pincodes: a 6-digit PIN -> centre point and size (Nominatim postcode search) + locality names (India Post).
A shop is placed at its PIN (then fine-tuned on the map); a distributor's coverage is the cells over its PINs.
"""

from __future__ import annotations

import logging
import math
import re
import time
import uuid
from collections import Counter

import h3
import httpx
from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..chain import wallets
from ..core import clock
from ..core.config import settings
from ..models import Distributor, Merchant
from . import calls, forecasts
from .common import CATEGORIES, haversine_km

log = logging.getLogger("mohalla.onboarding")

MERCHANT_INDEX_MIN = 101
DISTRIBUTOR_INDEX_BASE = 10_000
SHARE_MIN = 0.03  # a shop "stocks" a category at >= 3% of its sales (same as the pool engine)
DEFAULT_CENTER = {"lat": 19.1136, "lng": 72.8817}  # Marol, Andheri East
H3_R7_SPACING_KM = 2.43  # ~ centre-to-centre distance of neighbouring res-7 cells

SHOP_CATEGORIES = [
    {"id": "kirana", "label_en": "Kirana / general store", "label_hi": "किराना / जनरल स्टोर", "emoji": "🏪"},
    {"id": "pharmacy", "label_en": "Pharmacy", "label_hi": "मेडिकल / फ़ार्मेसी", "emoji": "💊"},
    {"id": "chai", "label_en": "Chai & snacks stall", "label_hi": "चाय-नाश्ता", "emoji": "☕"},
    {"id": "sweets", "label_en": "Sweet shop", "label_hi": "मिठाई की दुकान", "emoji": "🍬"},
    {"id": "dairy", "label_en": "Dairy", "label_hi": "डेयरी", "emoji": "🥛"},
    {"id": "bakery", "label_en": "Bakery", "label_hi": "बेकरी", "emoji": "🍞"},
]
SHOP_CATEGORY_IDS = {c["id"] for c in SHOP_CATEGORIES}


def product_categories() -> list[dict]:
    return [{"id": k, "label_en": v["en"], "label_hi": v["hi"], "emoji": v["emoji"]} for k, v in CATEGORIES.items()]


# ------------------------------------------------------------------ geo
def check_latlng(lat: float, lng: float) -> None:
    if not (-90 <= lat <= 90 and -180 <= lng <= 180) or (lat == 0 and lng == 0):
        raise HTTPException(422, "Pick your location on the map")


def cell_dict(c: str, merchants: int = 0) -> dict:
    lat, lng = h3.cell_to_latlng(c)
    return {"h3": c, "center": {"lat": round(lat, 6), "lng": round(lng, 6)},
            "boundary": [[round(a, 6), round(b, 6)] for a, b in h3.cell_to_boundary(c)], "merchants": merchants}


def cells_within(lat: float, lng: float, radius_km: float) -> list[str]:
    """H3 res-7 cells whose centre is within radius_km of the pin (always includes the pin's own cell)."""
    check_latlng(lat, lng)
    radius_km = min(15.0, max(0.5, float(radius_km)))
    home = h3.latlng_to_cell(lat, lng, 7)
    k = int(math.ceil(radius_km / H3_R7_SPACING_KM)) + 1
    out = [c for c in h3.grid_disk(home, k) if haversine_km(lat, lng, *h3.cell_to_latlng(c)) <= radius_km]
    if home not in out:
        out.insert(0, home)
    return sorted(set(out))


def normalize_cells(cells: list[str] | None) -> list[str]:
    """Valid res-7 cells (finer cells are mapped to their res-7 parent). 422 on garbage."""
    out = set()
    for c in cells or []:
        c = str(c).strip().lower()
        if not c:
            continue
        if not h3.is_valid_cell(c):
            raise HTTPException(422, f"Not a valid H3 cell: {c[:20]}")
        r = h3.get_resolution(c)
        if r < 7:
            raise HTTPException(422, "Coverage cells are too large (use H3 resolution 7)")
        out.add(c if r == 7 else h3.cell_to_parent(c, 7))
    if len(out) > 400:
        raise HTTPException(422, "Coverage is too large (max 400 cells)")
    return sorted(out)


_geo_cache: dict[tuple, tuple[float, str | None, str | None]] = {}


def clean_postcode(v) -> str | None:
    """OSM postcodes are free text ("400 059", "400059;400072"): the first valid 6-digit PIN, else None."""
    for part in re.split(r"[;,]", str(v or "")):
        p = re.sub(r"\s+", "", part)
        if PIN_RE.match(p):
            return p
    return None
_last_call = 0.0


def _area_from(addr: dict) -> str | None:
    local = (addr.get("neighbourhood") or addr.get("suburb") or addr.get("quarter") or addr.get("village")
             or addr.get("hamlet") or addr.get("residential"))
    # suburb reads better than admin names like "Mumbai Zone 3" (city_district)
    wider = next((v for v in (addr.get("suburb"), addr.get("town"), addr.get("city")) if v and v != local), None)
    parts = [p for p in (local, wider) if p]
    if len(parts) == 2 and parts[0] == parts[1]:
        parts = parts[:1]
    return ", ".join(parts)[:80] or None


async def reverse_geocode(lat: float, lng: float) -> dict:
    """OSM Nominatim reverse geocoding (usage policy: <= 1 request/s, identifying User-Agent, cached).
    Never raises: area_name is None (source 'none') when OSM can't be reached."""
    global _last_call
    check_latlng(lat, lng)
    out = {"lat": lat, "lng": lng, "h3_r7": h3.latlng_to_cell(lat, lng, 7), "h3_r8": h3.latlng_to_cell(lat, lng, 8),
           "area_name": None, "postcode": None, "source": "none"}
    key = (round(lat, 4), round(lng, 4))
    hit = _geo_cache.get(key)
    if hit and time.monotonic() - hit[0] < 24 * 3600:
        return {**out, "area_name": hit[1], "postcode": hit[2], "source": "osm" if hit[1] else "none"}
    if not settings.nominatim_url:
        return out
    wait = 1.0 - (time.monotonic() - _last_call)
    if wait > 0:
        import asyncio

        await asyncio.sleep(wait)
    _last_call = time.monotonic()
    try:
        async with httpx.AsyncClient(timeout=4.0, headers={"User-Agent": settings.geo_user_agent}) as c:
            r = await c.get(f"{settings.nominatim_url.rstrip('/')}/reverse",
                            params={"format": "jsonv2", "lat": lat, "lon": lng, "zoom": 16, "addressdetails": 1,
                                    "accept-language": "en"})
        if r.status_code != 200:
            raise RuntimeError(f"HTTP {r.status_code}")
        address = (r.json() or {}).get("address") or {}
        name = _area_from(address)
        postcode = clean_postcode(address.get("postcode"))
    except Exception as e:  # noqa: BLE001 - graceful fallback
        log.info("reverse geocode failed (%s); no area name", e)
        return out
    _geo_cache[key] = (time.monotonic(), name, postcode)
    if len(_geo_cache) > 5000:
        _geo_cache.clear()
    return {**out, "area_name": name, "postcode": postcode, "source": "osm" if name else "none"}


# ------------------------------------------------------------------ pincodes
PIN_RE = re.compile(r"^[1-9][0-9]{5}$")
PIN_RADIUS_DEFAULT_KM = 2.5  # a city PIN is a few km across; used when OSM has no outline for it
PIN_RADIUS_MIN_KM, PIN_RADIUS_MAX_KM = 1.5, 8.0
_pin_cache: dict[str, tuple[float, dict]] = {}


def clean_pincode(pin: str | None, required: bool = False) -> str | None:
    v = re.sub(r"\s+", "", str(pin or ""))
    if not v:
        if required:
            raise HTTPException(422, "Enter the 6-digit pincode")
        return None
    if not PIN_RE.match(v):
        raise HTTPException(422, f"'{v[:10]}' is not a 6-digit Indian pincode")
    return v


async def _nominatim(path: str, params: dict) -> list | dict | None:
    """One Nominatim call under the usage policy (<= 1 request/s, identifying User-Agent). None on failure."""
    global _last_call
    if not settings.nominatim_url:
        return None
    wait = 1.0 - (time.monotonic() - _last_call)
    if wait > 0:
        import asyncio

        await asyncio.sleep(wait)
    _last_call = time.monotonic()
    try:
        async with httpx.AsyncClient(timeout=6.0, headers={"User-Agent": settings.geo_user_agent}) as c:
            r = await c.get(f"{settings.nominatim_url.rstrip('/')}/{path}", params={**params, "format": "jsonv2"})
        return r.json() if r.status_code == 200 else None
    except Exception as e:  # noqa: BLE001 - graceful fallback
        log.info("nominatim %s failed (%s)", path, e)
        return None


async def _india_post(pin: str) -> dict | None:
    """Post offices for a PIN: {"localities": [...], "district", "state"}. None when unknown or unreachable."""
    if not settings.india_post_url:
        return None
    try:
        async with httpx.AsyncClient(timeout=6.0, headers={"User-Agent": settings.geo_user_agent}) as c:
            r = await c.get(f"{settings.india_post_url.rstrip('/')}/pincode/{pin}")
        body = r.json() if r.status_code == 200 else None
        res = body[0] if isinstance(body, list) and body else None
        offices = (res or {}).get("PostOffice") or []
        if not res or res.get("Status") != "Success" or not offices:
            return {"localities": [], "district": None, "state": None, "found": False}
        # delivery offices first: they are the neighbourhoods people actually name
        offices = sorted(offices, key=lambda o: o.get("DeliveryStatus") != "Delivery")
        names = list(dict.fromkeys(" ".join(str(o.get("Name") or "").split()) for o in offices if o.get("Name")))
        return {"localities": names[:12], "district": offices[0].get("District"), "state": offices[0].get("State"),
                "found": True}
    except Exception as e:  # noqa: BLE001 - graceful fallback
        log.info("india post lookup failed for %s (%s)", pin, e)
        return None


def _radius_from(place: dict) -> float:
    """Half the PIN's size from its OSM outline. Most Indian PINs are only a point in OSM, whose bounding box is a
    fixed placeholder, so only a real postal boundary is measured; otherwise a typical city PIN radius."""
    if place.get("category") != "boundary" and place.get("type") != "postal_code":
        return PIN_RADIUS_DEFAULT_KM
    try:
        s, n, w, e = (float(x) for x in place.get("boundingbox"))
    except (TypeError, ValueError):
        return PIN_RADIUS_DEFAULT_KM
    half_diag = haversine_km(s, w, n, e) / 2
    if half_diag < 0.5:  # a point, not an outline
        return PIN_RADIUS_DEFAULT_KM
    return round(min(PIN_RADIUS_MAX_KM, max(PIN_RADIUS_MIN_KM, half_diag * 0.8)), 1)


async def pincode_lookup(pin: str) -> dict:
    """Where a PIN is and how big it is. 404 when neither source knows it, 503 when both are unreachable."""
    pin = clean_pincode(pin, required=True)
    hit = _pin_cache.get(pin)
    if hit and time.monotonic() - hit[0] < 7 * 24 * 3600:
        return hit[1]
    import asyncio

    osm, post = await asyncio.gather(
        _nominatim("search", {"postalcode": pin, "countrycodes": "in", "addressdetails": 1, "limit": 1}),
        _india_post(pin))
    place = osm[0] if isinstance(osm, list) and osm else None
    if place is None and post and post.get("found"):
        # OSM has no point for this PIN: find its main locality instead
        q = ", ".join(x for x in (post["localities"][0], post.get("district"), post.get("state"), "India") if x)
        found = await _nominatim("search", {"q": q, "countrycodes": "in", "addressdetails": 1, "limit": 1})
        place = found[0] if isinstance(found, list) and found else None
        if place is not None:  # a locality's outline is not the PIN's: use the default size
            place = {**place, "category": "place", "type": "locality"}
    if place is None:
        if osm is None and post is None:
            raise HTTPException(503, "Couldn't look up the pincode right now. Drop a pin on the map instead.")
        raise HTTPException(404, f"Couldn't find pincode {pin}. Check it, or drop a pin on the map instead.")
    lat, lng = float(place["lat"]), float(place["lon"])
    addr = place.get("address") or {}
    localities = (post or {}).get("localities") or []
    district = (post or {}).get("district") or addr.get("state_district") or addr.get("city")
    state = (post or {}).get("state") or addr.get("state")
    city = addr.get("city") or addr.get("town") or district
    local = localities[0] if localities else (addr.get("suburb") or addr.get("neighbourhood"))
    area = ", ".join(dict.fromkeys(x for x in (local, city) if x))[:80] or None
    out = {"pincode": pin, "lat": round(lat, 6), "lng": round(lng, 6),
           "radius_km": _radius_from(place), "area_name": area,
           "localities": localities, "district": district, "state": state, "h3_r7": h3.latlng_to_cell(lat, lng, 7),
           "source": "+".join(s for s, ok in (("osm", True), ("indiapost", bool(localities))) if ok)}
    _pin_cache[pin] = (time.monotonic(), out)
    if len(_pin_cache) > 5000:
        _pin_cache.clear()
    return out


async def cells_for_pincodes(pins: list[str]) -> tuple[list[str], list[dict]]:
    """Coverage over a list of PINs: the res-7 cells within each PIN's radius of its centre."""
    clean = list(dict.fromkeys(clean_pincode(p, required=True) for p in pins if str(p).strip()))
    if not clean:
        raise HTTPException(422, "Add at least one pincode you deliver to")
    if len(clean) > 30:
        raise HTTPException(422, "Up to 30 pincodes")
    places, cells = [], set()
    for p in clean:
        info = await pincode_lookup(p)
        places.append(info)
        cells.update(cells_within(info["lat"], info["lng"], info["radius_km"]))
    return normalize_cells(sorted(cells)), places


async def merchants_per_cell(session: AsyncSession, cells: list[str]) -> dict[str, int]:
    if not cells:
        return {}
    from .live import real_merchants

    rows = (await session.execute(select(Merchant.h3_r7, func.count()).where(
        Merchant.h3_r7.in_(cells), real_merchants()).group_by(Merchant.h3_r7))).all()
    return {c: int(n) for c, n in rows}


# ------------------------------------------------------------------ wallets
async def next_merchant_index(session: AsyncSession) -> int:
    top = (await session.execute(select(func.max(Merchant.wallet_index))
                                 .where(Merchant.wallet_index < DISTRIBUTOR_INDEX_BASE))).scalar()
    idx = max(MERCHANT_INDEX_MIN, (top or 0) + 1)
    if idx >= DISTRIBUTOR_INDEX_BASE:
        raise HTTPException(507, "No free shop wallet slots")
    return idx


async def next_distributor_index(session: AsyncSession) -> int:
    top = (await session.execute(select(func.max(Distributor.wallet_index)))).scalar()
    return max(DISTRIBUTOR_INDEX_BASE, (top or DISTRIBUTOR_INDEX_BASE - 1) + 1)


WALLET_RE = re.compile(r"^0x[0-9a-fA-F]{40}$")


def checksum(addr: str) -> str:
    if not WALLET_RE.match(addr or ""):
        raise HTTPException(422, "Wallet address must look like 0x followed by 40 hex characters")
    from eth_utils import to_checksum_address

    return to_checksum_address(addr)


# ------------------------------------------------------------------ shops
def clean(s: str | None, field: str, n: int) -> str:
    v = " ".join((s or "").split())
    if len(v) < 2:
        raise HTTPException(422, f"Please enter the {field}")
    return v[:n]


async def upsert_merchant(session: AsyncSession, current: Merchant | None, *, shop_name: str, owner_name: str,
                          category: str, lang: str, lat: float, lng: float, area_name: str | None,
                          pincode: str | None = None) -> Merchant:
    if category not in SHOP_CATEGORY_IDS:
        raise HTTPException(422, f"category must be one of {', '.join(sorted(SHOP_CATEGORY_IDS))}")
    check_latlng(lat, lng)
    pin = clean_pincode(pincode)
    name, owner = clean(shop_name, "shop name", 160), clean(owner_name, "owner's name", 120)
    area = " ".join((area_name or "").split())[:80]
    if not area:
        area = (await reverse_geocode(lat, lng))["area_name"] or f"{lat:.4f}, {lng:.4f}"
    r8, r7 = h3.latlng_to_cell(lat, lng, 8), h3.latlng_to_cell(lat, lng, 7)
    lang = lang if lang in ("hi", "en") else "hi"
    if current is not None and not current.is_simulated:  # edit my own real shop
        m = current
        m.name, m.owner_name, m.category, m.lang = name, owner, category, lang
        m.lat, m.lng, m.h3_r8, m.h3_r7, m.area_name = lat, lng, r8, r7, area
        if pin:
            m.pincode = pin
        forecasts.invalidate(m.id)  # shop type may have changed -> default mix
        return m
    idx = await next_merchant_index(session)
    m = Merchant(id=uuid.uuid4(), shop_no=idx - 100, name=name, owner_name=owner, category=category, lat=lat, lng=lng,
                 h3_r8=r8, h3_r7=r7, area_name=area, pincode=pin, lang=lang, wallet_index=idx,
                 wallet_address=wallets.address(idx), wallet_balance_paise=0, seed_balance_paise=0,
                 base_daily_paise=0, sales_stability=0.5, onboarded_on=clock.today(), is_demo=False,
                 is_simulated=False, created_at=clock.now())
    session.add(m)
    await session.flush()
    return m


async def save_contact(session: AsyncSession, m: Merchant, phone: str | None, consent: bool, lang: str) -> None:
    if phone and phone.strip():
        await calls.set_contact(session, m, phone, bool(consent), lang)


# ------------------------------------------------------------------ distributors
async def coverage_from(cells: list[str] | None, center: dict | None, radius_km: float | None,
                        pincodes: list[str] | None = None) -> list[str] | None:
    """Coverage cells: as picked on the map, else over the PINs, else a circle around a pin."""
    if cells:
        return normalize_cells(cells)
    if pincodes:
        return (await cells_for_pincodes(pincodes))[0]
    if center and radius_km:
        return cells_within(float(center["lat"]), float(center["lng"]), float(radius_km))
    return None


async def upsert_distributor(session: AsyncSession, current: Distributor | None, *, company_name: str | None,
                             phone: str | None, coverage: list[str] | None, categories: list[str] | None,
                             wallet_address: str | None, create: bool, pincodes: list[str] | None = None) -> Distributor:
    cats = None
    if categories is not None:
        bad = [c for c in categories if c not in CATEGORIES]
        if bad:
            raise HTTPException(422, f"Unknown product category: {bad[0]}")
        cats = sorted(set(categories))
    pins = None
    if pincodes is not None:
        pins = list(dict.fromkeys(clean_pincode(p, required=True) for p in pincodes if str(p).strip()))[:30]
    num = calls.normalize_phone(phone) if phone and phone.strip() else None
    addr = checksum(wallet_address.strip()) if wallet_address and wallet_address.strip() else None
    if current is not None and not current.is_simulated:
        d = current
        if company_name is not None:
            d.name = clean(company_name, "company name", 120)
        if phone is not None:
            d.phone = num
        if coverage is not None:
            if not coverage:
                raise HTTPException(422, "Pick at least one area you deliver to")
            d.coverage_h3 = coverage
        if cats is not None:
            d.categories = cats
        if pins is not None:
            d.pincodes = pins
        if addr:
            d.wallet_address = addr
        return d
    if not create:
        raise HTTPException(404, "Register your company first (POST /onboarding/distributor)")
    if not coverage:
        raise HTTPException(422, "Pick the area you deliver to on the map")
    idx = await next_distributor_index(session)
    d = Distributor(id=uuid.uuid4(), key=f"d{idx}", name=clean(company_name, "company name", 120), coverage_h3=coverage,
                    categories=cats or [], pincodes=pins or None, wallet_index=idx, wallet_address=addr or wallets.address(idx), phone=num,
                    is_simulated=False)
    session.add(d)
    await session.flush()
    return d


def most_common(values) -> str | None:
    c = Counter(v for v in values if v)
    return c.most_common(1)[0][0] if c else None
