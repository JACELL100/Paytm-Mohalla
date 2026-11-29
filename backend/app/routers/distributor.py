from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import CurrentUser, distributor_or_ops
from ..core.db import get_session
from ..models import Delivery, Pool, PoolCommitment
from ..services import cache, pools
from ..services.live import real_pools

router = APIRouter(prefix="/d", tags=["distributor"])


def _scope(q, user: CurrentUser):
    q = q.where(real_pools())  # live mode: no sandbox pools
    if user.role == "distributor" and user.distributor:
        return q.where(Pool.distributor_id == user.distributor.id)
    return q


def _uuid(s: str):
    try:
        return uuid.UUID(s)
    except ValueError:
        return None


@router.get("/orders")
async def orders(user: CurrentUser = Depends(distributor_or_ops), session: AsyncSession = Depends(get_session)):
    """4 statements: auth, pools, members, deliveries (shop names come from the static cache)."""
    where = Pool.status.in_(("funded", "settled"))
    if user.role == "distributor" and user.distributor:
        where = (Pool.status.in_(("funded", "settled"))) & (Pool.distributor_id == user.distributor.id)
    views = await pools.load_views(session, where)
    views = sorted(views, key=lambda v: (v.pool.status != "funded",
                                         -(v.pool.funded_at or v.pool.created_at).timestamp()))[:20]
    dels = {}
    if views:
        for d in (await session.execute(select(Delivery).where(
                Delivery.pool_id.in_([v.pool.id for v in views])))).scalars():
            dels[(d.pool_id, d.merchant_id)] = d
    st = await cache.static(session)
    out = []
    for v, pd in zip(views, await pools.serialize_many(session, views, viewer=False)):
        rows = []
        for c in sorted(v.members, key=lambda c: st.merchants[c.merchant_id].shop_no):
            m = st.merchants[c.merchant_id]
            d = dels.get((v.pool.id, c.merchant_id))
            status = "refunded" if c.status == "refunded" else (d.status if d else "pending")
            rows.append({"merchant": {"id": str(m.id), "name": m.name, "lat": m.lat, "lng": m.lng}, "cases": c.cases,
                         "amount_paise": c.amount_paise, "status": status})
        out.append({"pool": pd, "deliveries": rows})
    return out


@router.get("/deliveries/{pool_id}/{merchant_id}/qr")
async def delivery_qr(pool_id: str, merchant_id: str, user: CurrentUser = Depends(distributor_or_ops),
                      session: AsyncSession = Depends(get_session)):
    """Demo (simulated) pools: the old HMAC QR, unchanged. Live pools: the shop's active on-chain voucher
    (services/delivery.py), `qr_payload` = its /v/<hash> URL."""
    from ..services import delivery as dsvc

    try:
        p = await dsvc.pool_for(session, user, pool_id)
        if p.is_simulated:
            return await dsvc.legacy_qr(session, user, pool_id, merchant_id)
        v = await dsvc.issue(session, user, pool_id, merchant_id)
    except dsvc.VoucherError as e:
        raise HTTPException(e.status, e.message) from e
    vd = await dsvc.one(session, v)
    await session.commit()
    return {"qr_payload": vd["qr_url"], "expires_at": vd["expires_at"], "voucher_hash": vd["voucher_hash"],
            "qr_url": vd["qr_url"], "voucher": vd}


@router.get("/summary")
async def summary(user: CurrentUser = Depends(distributor_or_ops), session: AsyncSession = Depends(get_session)):
    """3 statements: auth, pools by status, deliveries joined to commitments."""
    funded = (await session.execute(_scope(select(Pool.id).where(Pool.status == "funded"), user))).all()
    ds = (await session.execute(_scope(
        select(Delivery, PoolCommitment).join(
            PoolCommitment, (PoolCommitment.pool_id == Delivery.pool_id)
            & (PoolCommitment.merchant_id == Delivery.merchant_id)).join(Pool, Pool.id == Delivery.pool_id),
        user))).all()
    delivered = [(d, c) for d, c in ds if d.status == "delivered"]
    pending = [(d, c) for d, c in ds if d.status == "pending"]
    on_time = sum(1 for d, _ in delivered if d.on_time)
    return {"funded_pools": len(funded), "cases_to_deliver": sum(c.cases for _, c in pending),
            "received_paise": int(sum(d.payout_paise or 0 for d, _ in delivered)),
            "pending_paise": int(sum(c.amount_paise for _, c in pending)),
            "on_time_rate": round(on_time / len(delivered), 3) if delivered else 1.0}
