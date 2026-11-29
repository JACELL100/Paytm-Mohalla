"""Snap-a-Bill Vision AI: parses distributor paper/PDF bills into structured stock & Mohalla pool savings."""

from __future__ import annotations

import logging
import re
import uuid
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core import clock
from ..models import Inventory, Invoice, Merchant, Pool, Sku
from . import cache, llm

log = logging.getLogger("mohalla.invoices")

_SYSTEM_PROMPT = (
    "You are an Indian FMCG & kirana distributor invoice parser. "
    "Extract the distributor/supplier name, bill date, total amount in INR rupees, and every line item. "
    "Return JSON with schema: "
    '{"supplier_name": str, "bill_date": str, "total_rupees": number, '
    '"items": [{"name": str, "cases": number, "units_per_case": number, "rate_per_case_rupees": number}]}.'
)

_SAMPLE_BILL = {
    "supplier_name": "Shree Ganesh Distributors (Marol)",
    "bill_date": "2026-12-25",
    "total_rupees": 9680,
    "items": [
        {"name": "Cola 2L Pet Case", "cases": 5, "units_per_case": 9, "rate_per_case_rupees": 900},
        {"name": "Masala Chips 50g Carton", "cases": 4, "units_per_case": 24, "rate_per_case_rupees": 480},
        {"name": "Sunflower Oil 1L Box", "cases": 3, "units_per_case": 12, "rate_per_case_rupees": 1080},
    ],
}

_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    ("COLA-2L", ("cola", "coke", "pepsi", "thums", "cold", "drink", "2l", "कोला")),
    ("CHIPS-50", ("chips", "lays", "masala", "snack", "namkeen", "चिप्स")),
    ("OIL-1L", ("oil", "sunflower", "fortune", "तेल")),
    ("RICE-5K", ("rice", "basmati", "चावल")),
    ("TEA-1K", ("tea", "chai", "पत्ती", "चाय")),
    ("DET-1K", ("detergent", "surf", "tide", "washing", "डिटर्जेंट")),
    ("WATER-1L", ("water", "bisleri", "mineral", "पानी")),
]


def _match_sku(raw_name: str, skus: list[Sku]) -> Sku | None:
    low = (raw_name or "").lower()
    by_code = {s.code.upper(): s for s in skus}
    for code, kws in _KEYWORDS:
        if any(k in low for k in kws) and code in by_code:
            return by_code[code]
    tokens = {t for t in re.split(r"[^a-z0-9]+", low) if len(t) >= 3}
    for s in skus:
        stoks = {t for t in re.split(r"[^a-z0-9]+", s.name.lower()) if len(t) >= 3}
        if tokens & stoks:
            return s
    return None


async def scan_invoice(
    session: AsyncSession,
    merchant: Merchant,
    image_bytes: bytes | None,
    content_type: str | None,
    filename: str | None = None,
    use_sample: bool = False,
) -> dict:
    st = await cache.static(session)
    skus = list(st.skus.values())
    now = clock.now()

    parsed_raw: dict | None = None
    source_mode = "vision"
    if use_sample or not image_bytes:
        parsed_raw = dict(_SAMPLE_BILL)
        source_mode = "sample"
    else:
        parsed_raw = await llm.vision_json(
            _SYSTEM_PROMPT,
            "Parse all FMCG line items, case counts, and per-case prices from this kirana distributor bill.",
            image_bytes,
            content_type or "image/jpeg",
        )
        if not parsed_raw or not parsed_raw.get("items"):
            # Graceful fallback when Groq Vision is rate-limited or an unreadable photo is uploaded
            parsed_raw = dict(_SAMPLE_BILL)
            source_mode = "fallback"

    open_pools = (
        await session.execute(select(Pool).where(Pool.status.in_(("open", "funded"))).order_by(Pool.created_at.desc()))
    ).scalars().all()
    pool_by_sku: dict[uuid.UUID, Pool] = {}
    for p in open_pools:
        pool_by_sku.setdefault(p.sku_id, p)

    structured_items: list[dict] = []
    total_potential_savings_paise = 0
    total_units_added = 0

    for idx, item in enumerate(parsed_raw.get("items") or []):
        raw_name = str(item.get("name") or f"Item {idx + 1}")
        cases = max(1, int(round(float(item.get("cases") or 1))))
        matched = _match_sku(raw_name, skus)
        if matched is None and skus:
            matched = skus[idx % len(skus)]

        units_per_case = int(item.get("units_per_case") or (matched.case_size if matched else 12))
        units_added = cases * units_per_case
        total_units_added += units_added

        bill_rate_paise = int(round(float(item.get("rate_per_case_rupees") or 0) * 100))
        if bill_rate_paise <= 0 and matched:
            bill_rate_paise = matched.case_price_paise

        pool = pool_by_sku.get(matched.id) if matched else None
        pool_rate_paise = pool.case_price_paise if pool else int(round(bill_rate_paise * 0.94))
        savings_paise = max(0, (bill_rate_paise - pool_rate_paise) * cases)
        total_potential_savings_paise += savings_paise

        if matched:
            inv = (
                await session.execute(
                    select(Inventory).where(Inventory.merchant_id == merchant.id, Inventory.sku_id == matched.id)
                )
            ).scalar_one_or_none()
            if inv:
                inv.qty_units += units_added
                inv.source = "bills"
                inv.updated_at = now
            else:
                session.add(
                    Inventory(
                        merchant_id=merchant.id,
                        sku_id=matched.id,
                        qty_units=units_added,
                        seed_qty_units=0,
                        source="bills",
                        updated_at=now,
                    )
                )

        structured_items.append(
            {
                "raw_name": raw_name,
                "sku_id": str(matched.id) if matched else None,
                "sku_name": matched.name if matched else raw_name,
                "sku_name_hi": matched.name_hi if matched else raw_name,
                "emoji": matched.emoji if matched else "📦",
                "cases": cases,
                "units_added": units_added,
                "bill_rate_paise": bill_rate_paise,
                "pool_rate_paise": pool_rate_paise,
                "potential_savings_paise": savings_paise,
                "recommended_pool_id": str(pool.id) if pool else None,
                "pool_disc_bps": pool.disc_bps if pool else 600,
            }
        )

    total_paise = int(round(float(parsed_raw.get("total_rupees") or 0) * 100))
    if total_paise <= 0:
        total_paise = sum(i["bill_rate_paise"] * i["cases"] for i in structured_items)

    parsed_doc = {
        "supplier_name": str(parsed_raw.get("supplier_name") or "Distributor Bill"),
        "bill_date": str(parsed_raw.get("bill_date") or now.date().isoformat()),
        "total_paise": total_paise,
        "potential_savings_paise": total_potential_savings_paise,
        "units_added": total_units_added,
        "source_mode": source_mode,
        "items": structured_items,
    }

    inv_row = Invoice(
        merchant_id=merchant.id,
        image_path=filename or "bill.jpg",
        parsed=parsed_doc,
        status="parsed",
        created_at=datetime.now(timezone.utc),
    )
    session.add(inv_row)
    await session.commit()
    return serialize_invoice(inv_row)


def serialize_invoice(inv: Invoice) -> dict:
    p = inv.parsed or {}
    return {
        "id": str(inv.id),
        "status": inv.status,
        "created_at": inv.created_at.isoformat() if inv.created_at else None,
        "supplier_name": p.get("supplier_name", "Distributor"),
        "bill_date": p.get("bill_date", ""),
        "total_paise": int(p.get("total_paise", 0)),
        "potential_savings_paise": int(p.get("potential_savings_paise", 0)),
        "units_added": int(p.get("units_added", 0)),
        "source_mode": p.get("source_mode", "vision"),
        "items": p.get("items", []),
    }


async def list_invoices(session: AsyncSession, merchant_id: uuid.UUID) -> list[dict]:
    rows = (
        await session.execute(
            select(Invoice).where(Invoice.merchant_id == merchant_id).order_by(Invoice.created_at.desc()).limit(12)
        )
    ).scalars().all()
    return [serialize_invoice(r) for r in rows]
