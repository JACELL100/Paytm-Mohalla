"""Supply Risk Engine API (services/supply_risk.py).

GET  /supply-risk                          every product's supply risk + the factors behind it (merchants see
                                           only the categories their shop stocks; ?all=true shows everything)
GET  /supply-risk/{sku_code}               one product
POST /ops/supply-risk/refresh              fetch news / markets / weather now instead of waiting for the loop
POST /ops/supply-risk/scenarios/{key}      inject a demo scenario (always labelled simulated)
DELETE /ops/supply-risk/scenarios          remove every demo scenario
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import CurrentUser, current_user, ops_user
from ..core.db import get_session
from ..services import cache, supply_risk
from ..services.common import sku_dict

router = APIRouter(tags=["supply risk"])
_ORDER = {"high": 0, "medium": 1, "low": 2}


async def _overview(session: AsyncSession, categories: set[str] | None = None) -> dict:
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
            "scenarios": supply_risk.scenarios_view()}


@router.get("/supply-risk")
async def overview(all: bool = Query(False), user: CurrentUser = Depends(current_user),
                   session: AsyncSession = Depends(get_session)):
    cats = None
    if user.role == "merchant" and user.merchant and not all:
        mix = (await cache.static(session)).mixes.get(user.merchant.id) or {}
        cats = {c for c, share in mix.items() if share > 0} or None
    return await _overview(session, cats)


@router.get("/supply-risk/{sku_code}")
async def one(sku_code: str, user: CurrentUser = Depends(current_user), session: AsyncSession = Depends(get_session)):
    await supply_risk.ensure_loaded(session)
    sku = (await cache.static(session)).skus_by_code.get(sku_code)
    if sku is None:
        raise HTTPException(404, f"Unknown product '{sku_code}'")
    return {"sku": {**sku_dict(sku), "code": sku.code}, "risk": supply_risk.for_sku(sku.code, sku.name, sku.name_hi)}


@router.post("/ops/supply-risk/refresh")
async def refresh(user: CurrentUser = Depends(ops_user), session: AsyncSession = Depends(get_session)):
    await supply_risk.refresh(session)
    return await _overview(session)


@router.post("/ops/supply-risk/scenarios/{key}")
async def inject(key: str, user: CurrentUser = Depends(ops_user), session: AsyncSession = Depends(get_session)):
    if key not in supply_risk.SCENARIOS:
        raise HTTPException(404, f"Unknown scenario '{key}'. Try: {', '.join(supply_risk.SCENARIOS)}")
    await supply_risk.inject_scenario(session, key)
    return await _overview(session)


@router.delete("/ops/supply-risk/scenarios")
async def clear(user: CurrentUser = Depends(ops_user), session: AsyncSession = Depends(get_session)):
    await supply_risk.clear_scenarios(session)
    return await _overview(session)
