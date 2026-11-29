"""Snap-a-Bill Vision AI & Bill reader:
- `scan_invoice` / `list_invoices` (POST /m/invoices/scan, GET /m/invoices): parses distributor bills into stock & Mohalla pool savings.
- `create` / `apply` (POST /invoices, POST /invoices/{id}/apply): photo -> Groq vision -> line items fuzzy-matched to SKUs -> review -> stock + category mix.
"""

from __future__ import annotations

import base64
import io
import logging
import re
import uuid
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core import clock
from ..core.config import settings
from ..core.config_data import data_settings
from ..models import CategoryMix, Forecast, Inventory, Invoice, Merchant, Pool, Sku
from . import cache, forecasts, llm
from .common import category_meta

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


CASE_UNITS = {"case", "cases", "cs", "ctn", "carton", "cartons", "box", "boxes", "bx", "peti", "crate", "crates",
              "dabba", "pack of", "outer", "केस", "पेटी", "डिब्बा"}
MIX_WEIGHT = 0.3

PROMPT = (
    "You read Indian distributor / wholesale bills (tax invoices) for a small shop. Extract every product line. "
    "Return JSON: {\"supplier\": str|null, \"bill_no\": str|null, \"date\": \"YYYY-MM-DD\"|null, "
    "\"items\": [{\"name\": str, \"qty\": number, \"unit\": str, \"rate\": number, \"amount\": number}], "
    "\"total\": number|null}. qty and unit as printed (unit e.g. case, pcs, kg, box, ltr). rate and amount in "
    "rupees as numbers. Skip tax, discount, round-off and total lines. If the image is not a bill, return "
    "{\"items\": []}."
)


def _jpeg_data_url(data: bytes, content_type: str | None) -> str:
    """Downscale big photos (Groq accepts <= 4 MB base64 images); keep small ones as they are."""
    try:
        from PIL import Image, ImageOps

        img = Image.open(io.BytesIO(data))
        img = ImageOps.exif_transpose(img).convert("RGB")
        img.thumbnail((1600, 1600))
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=85)
        data, content_type = buf.getvalue(), "image/jpeg"
    except Exception:  # noqa: BLE001 - Pillow missing or odd format: send as is
        pass
    return f"data:{content_type or 'image/jpeg'};base64,{base64.b64encode(data).decode()}"


async def read_bill(data: bytes, content_type: str | None) -> dict:
    c = llm.client()
    if c is None:
        raise HTTPException(503, "The bill reader needs the AI service (GROQ_API_KEY is not set on the server). "
                                 "Please try again later.")
    url = _jpeg_data_url(data, content_type)
    try:
        r = await c.with_options(timeout=data_settings.vision_timeout_seconds).chat.completions.create(
            model=settings.groq_model_vision, temperature=0.1, max_tokens=2000,
            response_format={"type": "json_object"},
            messages=[{"role": "user", "content": [{"type": "text", "text": PROMPT},
                                                   {"type": "image_url", "image_url": {"url": url}}]}])
        text = r.choices[0].message.content or ""
    except Exception as e:  # noqa: BLE001
        log.warning("vision call failed: %s", e)
        raise HTTPException(503, "Couldn't read the bill right now (AI service busy). Please try again.") from e
    out = llm._extract_json(re.sub(r"<think>.*?</think>", "", text, flags=re.S))
    if out is None:
        raise HTTPException(502, "Couldn't read this bill. Try a sharper photo in good light.")
    return out


def _num(v) -> float | None:
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    m = re.search(r"-?\d[\d,]*(?:\.\d+)?", str(v))
    return float(m.group(0).replace(",", "")) if m else None


def sku_choices(skus: list[Sku]) -> dict[str, Sku]:
    """search text -> sku (English name, Hindi name, code words)"""
    out: dict[str, Sku] = {}
    for s in skus:
        out[s.name.lower()] = s
        out[s.name_hi] = s
        out[s.code.replace("_", " ")] = s
    return out


def match_items(items: list[dict], skus: list[Sku]) -> list[dict]:
    from rapidfuzz import fuzz, process

    choices = sku_choices(skus)
    keys = list(choices)
    rows = []
    for i, it in enumerate(items[:80]):
        name = str(it.get("name") or "").strip()
        if not name:
            continue
        qty = _num(it.get("qty")) or 0.0
        unit = str(it.get("unit") or "").strip().lower()
        hit = process.extractOne(name.lower(), keys, scorer=fuzz.WRatio, score_cutoff=62) if keys else None
        sku = choices[hit[0]] if hit else None
        in_cases = bool(set(re.split(r"[^a-zऀ-ॿ]+", unit)) & CASE_UNITS) or "pack of" in unit
        units = int(round(qty * (sku.case_size if (sku and in_cases) else 1)))
        rows.append({"line": i, "name": name, "qty": qty, "unit": unit or None, "rate_paise": _paise(it.get("rate")),
                     "amount_paise": _paise(it.get("amount")), "sku_id": str(sku.id) if sku else None,
                     "sku_name": sku.name if sku else None, "sku_emoji": sku.emoji if sku else None,
                     "category": sku.category if sku else None, "match_score": round(hit[1]) if hit else 0,
                     "qty_units": units, "in_cases": in_cases})
    return rows


def _paise(v) -> int | None:
    n = _num(v)
    return int(round(n * 100)) if n is not None else None


def invoice_dict(inv: Invoice, skus: list[Sku] | None = None) -> dict:
    p = inv.parsed or {}
    out = {"id": str(inv.id), "status": inv.status, "created_at": clock.iso(inv.created_at),
           "supplier": p.get("supplier"), "bill_no": p.get("bill_no"), "date": p.get("date"),
           "total_paise": p.get("total_paise"), "items": p.get("items", []), "applied": p.get("applied")}
    if skus is not None:
        out["skus"] = [{"id": str(s.id), "name": s.name, "name_hi": s.name_hi, "emoji": s.emoji,
                        "category": s.category, "case_size": s.case_size} for s in skus]
    return out


async def all_skus(session: AsyncSession) -> list[Sku]:
    st = await cache.static(session)
    return sorted(st.skus.values(), key=lambda s: (s.category, s.name))


async def create(session: AsyncSession, m: Merchant, data: bytes, content_type: str | None) -> dict:
    raw = await read_bill(data, content_type)
    skus = await all_skus(session)
    items = match_items([x for x in (raw.get("items") or []) if isinstance(x, dict)], skus)
    inv = Invoice(merchant_id=m.id, image_path=None, status="parsed", created_at=clock.now(),
                  parsed={"supplier": raw.get("supplier"), "bill_no": raw.get("bill_no"), "date": raw.get("date"),
                          "total_paise": _paise(raw.get("total")), "items": items,
                          "model": settings.groq_model_vision})
    session.add(inv)
    await session.commit()
    return invoice_dict(inv, skus)


async def apply(session: AsyncSession, m: Merchant, inv: Invoice, edits: list[dict] | None) -> dict:
    """edits: [{line, sku_id|null, qty_units}] from the review table (None = apply as parsed)."""
    if inv.status == "applied":
        raise HTTPException(409, "This bill was already applied")
    st = await cache.static(session)
    items = list((inv.parsed or {}).get("items", []))
    by_line = {it["line"]: dict(it) for it in items}
    if edits is not None:
        for e in edits:
            row = by_line.setdefault(int(e["line"]), {"line": int(e["line"]), "name": e.get("name") or "",
                                                      "amount_paise": None})
            row["sku_id"] = e.get("sku_id")
            row["qty_units"] = max(0, int(e.get("qty_units") or 0))
    now = clock.now()
    added: dict[uuid.UUID, int] = {}
    spend: dict[str, float] = {}
    for row in by_line.values():
        try:
            sid = uuid.UUID(row["sku_id"]) if row.get("sku_id") else None
        except ValueError:
            sid = None
        sku = st.skus.get(sid) if sid else None
        units = int(row.get("qty_units") or 0)
        if not sku or units <= 0:
            continue
        added[sku.id] = added.get(sku.id, 0) + units
        value = row.get("amount_paise") or units * sku.case_price_paise / sku.case_size
        spend[sku.category] = spend.get(sku.category, 0.0) + float(value)
    if not added:
        raise HTTPException(400, "Nothing to apply: match at least one line to a product")
    inv_rows = {r.sku_id: r for r in (await session.execute(
        select(Inventory).where(Inventory.merchant_id == m.id, Inventory.sku_id.in_(list(added))))).scalars()}
    for sid, units in added.items():
        r = inv_rows.get(sid)
        if r:
            r.qty_units = int(r.qty_units) + units
            r.source, r.updated_at = "bills", now
        else:
            session.add(Inventory(merchant_id=m.id, sku_id=sid, qty_units=units, seed_qty_units=0, source="bills",
                                  updated_at=now))
    # category mix: blend this bill's spend shares into the shop's mix
    old = await forecasts.category_mix(session, m.id)
    tot = sum(spend.values())
    new = {c: (1 - MIX_WEIGHT) * old.get(c, 0.0) + MIX_WEIGHT * spend.get(c, 0.0) / tot
           for c in set(old) | set(spend)}
    s = sum(new.values())
    new = {c: round(v / s, 4) for c, v in new.items() if v / s >= 0.001}
    await session.execute(delete(CategoryMix).where(CategoryMix.merchant_id == m.id))
    for c, v in new.items():
        session.add(CategoryMix(merchant_id=m.id, category=c, share=v))
    await session.execute(delete(Forecast).where(Forecast.merchant_id == m.id, Forecast.window_end >= clock.today()))
    inv.status = "applied"
    inv.parsed = {**(inv.parsed or {}), "items": list(by_line.values()),
                  "applied": {"at": clock.iso(now), "units": {str(k): v for k, v in added.items()}}}
    await session.commit()
    forecasts.invalidate(m.id)
    cache.invalidate_static()  # stockists per category come from the mix
    return {"invoice": invoice_dict(inv), "stock_added": [
        {"sku_id": str(k), "name": st.skus[k].name, "emoji": st.skus[k].emoji, "units": v} for k, v in added.items()],
        "category_mix": [{"category": c, "label_en": category_meta(c)["en"], "label_hi": category_meta(c)["hi"],
                          "share": v} for c, v in sorted(new.items(), key=lambda x: -x[1])]}
