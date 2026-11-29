"""Distributor schemes (item, case price, discount slabs, validity) and "Start a pool" from a scheme.

Start a pool invites the real shops in the distributor's coverage (H3 res-7 cells) that stock the item's category
(their scanned-bill mix, or their shop type's typical mix); if none do, every real shop in coverage. It needs
MIN_POOL_SHOPS shops. Target = one of the scheme's slabs; the deadline is in real hours.
"""

from __future__ import annotations

import math
import uuid
from collections import defaultdict
from datetime import date, timedelta

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core import clock
from ..core.config import settings
from ..models import CategoryMix, Distributor, Inventory, Merchant, Pool, PoolInvite, Scheme, Sku
from . import cache, nudges, pools
from .common import sku_dict
from .forecast_real import default_mix
from .live import real_merchants
from .onboarding import SHARE_MIN, most_common


def catalogue_sku(s: Sku) -> dict:
    return {**sku_dict(s), "name_hi": s.name_hi}


def validate_slabs(slabs: list[dict]) -> list[dict]:
    if not slabs or len(slabs) > 4:
        raise HTTPException(422, "Add 1 to 4 discount slabs")
    out = []
    for s in slabs:
        mc, bps = int(s.get("min_cases", 0)), int(s.get("disc_bps", 0))
        if not 1 <= mc <= 10_000:
            raise HTTPException(422, "Slab size must be 1 to 10,000 cases")
        if not 1 <= bps <= 3000:
            raise HTTPException(422, "Slab discount must be between 0.01% and 30%")
        out.append({"min_cases": mc, "disc_bps": bps})
    out.sort(key=lambda s: s["min_cases"])
    if len({s["min_cases"] for s in out}) != len(out):
        raise HTTPException(422, "Two slabs have the same size")
    return out


def validate_dates(valid_from: date, valid_to: date) -> None:
    if valid_to < valid_from:
        raise HTTPException(422, "The scheme must end after it starts")
    if valid_to < clock.today():
        raise HTTPException(422, "The end date is in the past")
    if (valid_to - valid_from).days > 366:
        raise HTTPException(422, "A scheme can run for at most a year")


def is_active(s: Scheme) -> bool:
    return s.valid_from <= clock.today() <= s.valid_to


async def get_own(session: AsyncSession, scheme_id: str, dist: Distributor | None) -> Scheme:
    try:
        sid = uuid.UUID(scheme_id)
    except ValueError as e:
        raise HTTPException(404, "Scheme not found") from e
    s = await session.get(Scheme, sid)
    if s is None or (dist is not None and s.distributor_id != dist.id):
        raise HTTPException(404, "Scheme not found")
    return s


async def serialize(session: AsyncSession, schemes: list[Scheme]) -> list[dict]:
    if not schemes:
        return []
    st = await cache.static(session)
    ids = [s.id for s in schemes]
    started = dict((await session.execute(select(Pool.scheme_id, func.count()).where(Pool.scheme_id.in_(ids))
                                          .group_by(Pool.scheme_id))).all())
    live_pools: dict = {}
    for p in (await session.execute(select(Pool).where(Pool.scheme_id.in_(ids), Pool.status.in_(("open", "funded")))
                                    .order_by(Pool.created_at))).scalars():
        live_pools[p.scheme_id] = p  # newest wins
    out = []
    for s in schemes:
        sku = st.skus.get(s.sku_id) or await session.get(Sku, s.sku_id)
        p = live_pools.get(s.id)
        out.append({
            "id": str(s.id), "sku": catalogue_sku(sku), "case_price_paise": int(s.case_price_paise or sku.case_price_paise),
            "slabs": [{"min_cases": int(x["min_cases"]), "disc_bps": int(x["disc_bps"])} for x in s.slabs],
            "valid_from": s.valid_from.isoformat(), "valid_to": s.valid_to.isoformat(), "active": is_active(s),
            "open_pool": {"id": str(p.id), "status": p.status, "committed_cases": p.committed_cases,
                          "target_cases": p.target_cases, "deadline": clock.iso(p.deadline)} if p else None,
            "pools_started": int(started.get(s.id, 0)),
        })
    out.sort(key=lambda d: (not d["active"], d["valid_to"] < clock.today().isoformat(), d["sku"]["name"]))
    return out


# ------------------------------------------------------------------ reach + start a pool
async def _coverage_shops(session: AsyncSession, dist: Distributor, sku: Sku) -> tuple[list[Merchant], list[Merchant]]:
    """(real shops in coverage, those of them that stock the SKU's category)."""
    cover = list(dist.coverage_h3 or [])
    if not cover:
        return [], []
    shops = list((await session.execute(select(Merchant).where(Merchant.h3_r7.in_(cover), real_merchants())
                                        .order_by(Merchant.shop_no))).scalars())
    mixes: dict = defaultdict(dict)
    if shops:
        for mid, cat, share in (await session.execute(select(CategoryMix.merchant_id, CategoryMix.category,
                                                             CategoryMix.share)
                                                      .where(CategoryMix.merchant_id.in_([m.id for m in shops])))).all():
            mixes[mid][cat] = share
    stocking = [m for m in shops if (mixes[m.id] or default_mix(m.category)).get(sku.category, 0) >= SHARE_MIN]
    return shops, stocking


async def reach(session: AsyncSession, s: Scheme) -> dict:
    dist = await session.get(Distributor, s.distributor_id)
    sku = await session.get(Sku, s.sku_id)
    shops, stocking = await _coverage_shops(session, dist, sku)
    invite = stocking or shops
    n = settings.min_pool_shops
    reason = None
    has_open = (await session.execute(select(Pool.id).where(Pool.scheme_id == s.id, Pool.status == "open"))).first()
    if not is_active(s):
        reason = "This scheme isn't active today"
    elif has_open:
        reason = "This scheme already has an open pool"
    elif len(invite) < n:
        reason = f"Needs at least {n} shops in your area on Mohalla (found {len(invite)})"
    return {"merchants": len(shops), "stocking": len(stocking), "will_invite": len(invite), "min_pool_shops": n,
            "can_start": reason is None, "reason": reason}


async def start_pool(session: AsyncSession, s: Scheme, *, target_cases: int, deadline_hours: float,
                     delivery_days: float) -> tuple[Pool, int]:
    async with pools.POOL_LOCK:
        info = await reach(session, s)
        if not info["can_start"]:
            raise HTTPException(409, info["reason"])
        slab = next((x for x in s.slabs if int(x["min_cases"]) == int(target_cases)), None)
        if slab is None:
            raise HTTPException(422, "Target must be one of the scheme's slabs")
        if not 0.25 <= deadline_hours <= 72:
            raise HTTPException(422, "Deadline must be 15 minutes to 72 hours from now")
        if not 1 <= delivery_days <= 14:
            raise HTTPException(422, "Delivery must be 1 to 14 days after the deadline")
        dist = await session.get(Distributor, s.distributor_id)
        sku = await session.get(Sku, s.sku_id)
        shops, stocking = await _coverage_shops(session, dist, sku)
        members = stocking or shops
        now = clock.now()
        deadline = now + timedelta(hours=float(deadline_hours))
        lat = sum(m.lat for m in members) / len(members)
        lng = sum(m.lng for m in members) / len(members)
        p = await pools.create_pool(
            session, sku=sku, distributor=dist, scheme=s, target=int(slab["min_cases"]), disc_bps=int(slab["disc_bps"]),
            slabs=sorted(s.slabs, key=lambda x: x["min_cases"]), center_lat=round(lat, 6), center_lng=round(lng, 6),
            area_name=most_common(m.area_name for m in members) or "Mohalla", cluster_h3=most_common(m.h3_r7 for m in members),
            deadline=deadline, delivery_deadline=deadline + timedelta(days=float(delivery_days)))
        stock = {r[0]: r[1] for r in (await session.execute(select(Inventory.merchant_id, Inventory.qty_units).where(
            Inventory.sku_id == sku.id, Inventory.merchant_id.in_([m.id for m in members])))).all()}
        share = max(1, math.ceil(p.target_cases / len(members)))
        for m in members:
            st_units = int(stock.get(m.id, 0))
            reason = {"event": "", "uplift": 1.0, "stock_units": st_units, "need_cases": share}
            session.add(PoolInvite(pool_id=p.id, merchant_id=m.id, suggested_cases=share, reason=reason,
                                   status="invited", created_at=now))
            hi, en = nudges.invite_text(m, category=sku.category, sku_name=sku.name, sku_name_hi=sku.name_hi,
                                        event=None, event_hi=None, uplift=1.0, stock_cases=st_units // sku.case_size,
                                        need_cases=share, shops=len(members), target=p.target_cases,
                                        disc_bps=p.disc_bps)
            await nudges.create(session, m, "pool_invite", hi, en, p.id, llm_ok=False)
        await session.commit()
    return p, len(members)
