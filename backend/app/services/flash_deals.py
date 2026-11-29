"""Customer Flash-Deals: kiranas pass part of their bulk Mohalla slab discount to neighbourhood shoppers via Telegram."""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import FlashDeal, Merchant, Pool
from . import cache, telegram


def serialize_deal(d: FlashDeal) -> dict:
    return {
        "id": str(d.id),
        "merchant_id": str(d.merchant_id),
        "pool_id": str(d.pool_id) if d.pool_id else None,
        "sku_id": str(d.sku_id) if d.sku_id else None,
        "title_en": d.title_en,
        "title_hi": d.title_hi,
        "discount_pct": d.discount_pct,
        "original_price_paise": d.original_price_paise,
        "deal_price_paise": d.deal_price_paise,
        "coupon_code": d.coupon_code,
        "broadcast_count": d.broadcast_count,
        "claims_count": d.claims_count,
        "expires_at": d.expires_at.isoformat(),
        "created_at": d.created_at.isoformat(),
    }


async def create_flash_deal(
    session: AsyncSession,
    merchant: Merchant,
    *,
    pool_id: str | None = None,
    sku_id: str | None = None,
    discount_pct: int = 3,
    hours_valid: int = 12,
) -> dict:
    st = await cache.static(session)
    sku = None
    pid: uuid.UUID | None = None

    if pool_id:
        try:
            pid = uuid.UUID(pool_id)
            p = await session.get(Pool, pid)
            if p:
                sku = st.skus.get(p.sku_id)
        except ValueError:
            pid = None
    if sku is None and sku_id:
        try:
            sku = st.skus.get(uuid.UUID(sku_id))
        except ValueError:
            sku = None
    if sku is None and st.skus:
        sku = next(iter(st.skus.values()))

    disc = max(1, min(20, int(discount_pct)))
    orig_paise = sku.unit_retail_paise if sku else 10000
    deal_paise = int(round(orig_paise * (100 - disc) / 100))
    sku_slug = (sku.code.split("-")[0] if sku else "MOHALLA")[:6].upper()
    code = f"MOHALLA-{sku_slug}-{secrets.token_hex(2).upper()}"
    now = datetime.now(timezone.utc)

    deal = FlashDeal(
        id=uuid.uuid4(),
        merchant_id=merchant.id,
        pool_id=pid,
        sku_id=sku.id if sku else None,
        title_en=f"{sku.name if sku else 'Store Special'} · {disc}% off MRP",
        title_hi=f"{sku.name_hi if sku else 'दुकान स्पेशल'} · {disc}% की सीधी छूट",
        discount_pct=disc,
        original_price_paise=orig_paise,
        deal_price_paise=deal_paise,
        coupon_code=code,
        broadcast_count=0,
        claims_count=0,
        expires_at=now + timedelta(hours=max(1, min(72, int(hours_valid)))),
        created_at=now,
    )
    session.add(deal)
    await session.flush()
    sent = await telegram.notify_flash_deal(session, deal, merchant, sku)
    deal.broadcast_count = sent
    await session.commit()
    return serialize_deal(deal)


async def list_flash_deals(session: AsyncSession, merchant_id: uuid.UUID) -> list[dict]:
    rows = (
        await session.execute(
            select(FlashDeal).where(FlashDeal.merchant_id == merchant_id).order_by(FlashDeal.created_at.desc()).limit(10)
        )
    ).scalars().all()
    return [serialize_deal(r) for r in rows]
