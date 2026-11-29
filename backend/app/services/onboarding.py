"""Real onboarding (live mode): create a shop or a distributor from a signed-in Supabase user.

Wallets are HD-derived like the seed (app/chain/wallets.py):
  merchants     wallet_index = max(existing merchant index) + 1   (seed uses 101..400; stays below 10000)
  distributors  wallet_index = max(existing distributor index) + 1 (seed uses 10000..)
Location: browser geolocation or a map pin -> H3 res-7 / res-8 cells; area name from OpenStreetMap Nominatim
(reverse geocoding, proper User-Agent, cached, graceful fallback when offline or rate limited).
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


_geo_cache: dict[tuple, tuple[float, str | None]] = {}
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
           "area_name": None, "source": "none"}
    key = (round(lat, 4), round(lng, 4))
    hit = _geo_cache.get(key)
    if hit and time.monotonic() - hit[0] < 24 * 3600:
        return {**out, "area_name": hit[1], "source": "osm" if hit[1] else "none"}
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
        name = _area_from((r.json() or {}).get("address") or {})
    except Exception as e:  # noqa: BLE001 - graceful fallback
        log.info("reverse geocode failed (%s); no area name", e)
        return out
    _geo_cache[key] = (time.monotonic(), name)
    if len(_geo_cache) > 5000:
        _geo_cache.clear()
    return {**out, "area_name": name, "source": "osm" if name else "none"}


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
                          category: str, lang: str, lat: float, lng: float, area_name: str | None) -> Merchant:
    if category not in SHOP_CATEGORY_IDS:
        raise HTTPException(422, f"category must be one of {', '.join(sorted(SHOP_CATEGORY_IDS))}")
    check_latlng(lat, lng)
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
        forecasts.invalidate(m.id)  # shop type may have changed -> default mix
        return m
    idx = await next_merchant_index(session)
    m = Merchant(id=uuid.uuid4(), shop_no=idx - 100, name=name, owner_name=owner, category=category, lat=lat, lng=lng,
                 h3_r8=r8, h3_r7=r7, area_name=area, lang=lang, wallet_index=idx,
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
async def coverage_from(cells: list[str] | None, center: dict | None, radius_km: float | None) -> list[str] | None:
    if cells:
        return normalize_cells(cells)
    if center and radius_km:
        return cells_within(float(center["lat"]), float(center["lng"]), float(radius_km))
    return None


async def upsert_distributor(session: AsyncSession, current: Distributor | None, *, company_name: str | None,
                             phone: str | None, coverage: list[str] | None, categories: list[str] | None,
                             wallet_address: str | None, create: bool) -> Distributor:
    cats = None
    if categories is not None:
        bad = [c for c in categories if c not in CATEGORIES]
        if bad:
            raise HTTPException(422, f"Unknown product category: {bad[0]}")
        cats = sorted(set(categories))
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
        if addr:
            d.wallet_address = addr
        return d
    if not create:
        raise HTTPException(404, "Register your company first (POST /onboarding/distributor)")
    if not coverage:
        raise HTTPException(422, "Pick the area you deliver to on the map")
    idx = await next_distributor_index(session)
    d = Distributor(id=uuid.uuid4(), key=f"d{idx}", name=clean(company_name, "company name", 120), coverage_h3=coverage,
                    categories=cats or [], wallet_index=idx, wallet_address=addr or wallets.address(idx), phone=num,
                    is_simulated=False)
    session.add(d)
    await session.flush()
    return d


def most_common(values) -> str | None:
    c = Counter(v for v in values if v)
    return c.most_common(1)[0][0] if c else None
