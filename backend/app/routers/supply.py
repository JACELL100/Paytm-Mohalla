"""Supply Risk Engine API (services/supply_risk.py). The engine is a distributor tool: it warns the distributor
which products they supply (and which of their pools / deliveries) may be hit by a supply shock.

GET  /supply-risk                          every product's supply risk + the factors behind it. A distributor sees
                                           the categories they supply (?all=true shows everything) and `my_pools`:
                                           their open / funded pools whose product is at risk
GET  /supply-risk/{sku_code}               one product
POST /supply-risk/refresh                  distributor or ops: fetch news / markets / weather now (at most every
                                           REFRESH_COOLDOWN; otherwise returns the current view)
POST /ops/supply-risk/refresh              ops: fetch now, no cooldown
POST /ops/supply-risk/scenarios/{key}      inject a demo scenario (always labelled simulated)
DELETE /ops/supply-risk/scenarios          remove every demo scenario
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from ..core import clock
from ..core.auth import CurrentUser, distributor_or_ops, ops_user
from ..core.db import get_session
from ..models import Pool
from ..services import cache, pools, supply_risk
from ..services.common import sku_dict
from ..services.live import real_pools

router = APIRouter(tags=["supply risk"])
_ORDER = {"high": 0, "medium": 1, "low": 2}
REFRESH_COOLDOWN = timedelta(minutes=5)
_refresh_lock = asyncio.Lock()


async def _my_pools(session: AsyncSession, user: CurrentUser) -> list[dict]:
    """The distributor's open and funded pools whose product the engine flags (riskiest first)."""
    if user.role != "distributor" or not user.distributor:
        return []
    views = await pools.load_views(session, real_pools() & (Pool.distributor_id == user.distributor.id)
                                   & Pool.status.in_(("open", "funded")))
    st = await cache.static(session)
    out = []
    for v in views:
        sku = st.skus[v.pool.sku_id]
        risk = supply_risk.for_sku(sku.code, sku.name, sku.name_hi)
        if risk is None or risk["level"] == "low":
            continue
        out.append({"pool_id": str(v.pool.id), "status": v.pool.status, "sku": {**sku_dict(sku), "code": sku.code},
                    "target_cases": v.pool.target_cases, "committed_cases": v.pool.committed_cases,
                    "shops": len(v.members), "delivery_deadline": clock.iso(v.pool.delivery_deadline),
                    "area_name": v.pool.area_name, "risk": risk})
    out.sort(key=lambda p: (_ORDER[p["risk"]["level"]], -p["risk"]["score"]))
    return out


async def _overview(session: AsyncSession, user: CurrentUser | None = None, categories: set[str] | None = None) -> dict:
    await supply_risk.ensure_loaded(session)
    st = await cache.static(session)
    products = []
    for sku in st.skus.values():
        if categories is not None and sku.category not in categories:
            continue
        risk = supply_risk.for_sku(sku.code, sku.name, sku.name_hi)
        if risk is not None:
            products.append({"sku": {**sku_dict(sku), "code": sku.code}, "risk": risk})
    products.sort(key=lambda p: (_ORDER[p["risk"]["level"]], -p["risk"]["score"], p["sku"]["name"]))
    return {"status": supply_risk.status(), "drivers": supply_risk.drivers_view(), "products": products,
            "scenarios": supply_risk.scenarios_view(),
            "my_pools": await _my_pools(session, user) if user else [],
            "categories": sorted(categories) if categories is not None else None}


def _categories(user: CurrentUser, all_: bool) -> set[str] | None:
    if user.role == "distributor" and user.distributor and not all_:
        return set(user.distributor.categories or []) or None  # no categories picked: show everything
    return None


@router.get("/supply-risk")
async def overview(all: bool = Query(False), user: CurrentUser = Depends(distributor_or_ops),
                   session: AsyncSession = Depends(get_session)):
    return await _overview(session, user, _categories(user, all))


@router.get("/supply-risk/{sku_code}")
async def one(sku_code: str, user: CurrentUser = Depends(distributor_or_ops),
              session: AsyncSession = Depends(get_session)):
    await supply_risk.ensure_loaded(session)
    sku = (await cache.static(session)).skus_by_code.get(sku_code)
    if sku is None:
        raise HTTPException(404, f"Unknown product '{sku_code}'")
    return {"sku": {**sku_dict(sku), "code": sku.code}, "risk": supply_risk.for_sku(sku.code, sku.name, sku.name_hi)}


@router.post("/supply-risk/refresh")
async def refresh_now(all: bool = Query(False), user: CurrentUser = Depends(distributor_or_ops),
                      session: AsyncSession = Depends(get_session)):
    """'Check now' on the distributor screen. The feeds are shared, so one refresh serves everyone: skipped when
    another is running or the last one was under REFRESH_COOLDOWN ago."""
    last = supply_risk.status()["refreshed_at"]
    fresh = last and datetime.now(timezone.utc) - datetime.fromisoformat(last) < REFRESH_COOLDOWN
    if not fresh and not _refresh_lock.locked():
        async with _refresh_lock:
            await supply_risk.refresh(session)
    return await _overview(session, user, _categories(user, all))


@router.post("/ops/supply-risk/refresh")
async def refresh(user: CurrentUser = Depends(ops_user), session: AsyncSession = Depends(get_session)):
    await supply_risk.refresh(session)
    return await _overview(session, user)


@router.post("/ops/supply-risk/scenarios/{key}")
async def inject(key: str, user: CurrentUser = Depends(ops_user), session: AsyncSession = Depends(get_session)):
    if key not in supply_risk.SCENARIOS:
        raise HTTPException(404, f"Unknown scenario '{key}'. Try: {', '.join(supply_risk.SCENARIOS)}")
    await supply_risk.inject_scenario(session, key)
    return await _overview(session, user)


@router.delete("/ops/supply-risk/scenarios")
async def clear(user: CurrentUser = Depends(ops_user), session: AsyncSession = Depends(get_session)):
    await supply_risk.clear_scenarios(session)
    return await _overview(session, user)
