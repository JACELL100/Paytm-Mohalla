"""Real data in: Paytm statement upload, sales entry, bill reader, test top-up, Paytm webhook.
Contract: docs/API_CONTRACT.md, section "Real data"."""

from __future__ import annotations

import json
import uuid
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core import clock
from ..core.auth import CurrentUser, merchant_user
from ..core.config_data import data_settings
from ..core.db import get_session
from ..models import Invoice
from ..services import invoices, paytm, sales
from ..services.statement_parser import StatementError, parse_statement

router = APIRouter(tags=["real data"])


async def _read(file: UploadFile, max_mb: float) -> bytes:
    data = await file.read(int(max_mb * 1024 * 1024) + 1)
    if len(data) > max_mb * 1024 * 1024:
        raise HTTPException(413, f"File is too large (max {max_mb:g} MB)")
    if not data:
        raise HTTPException(400, "The file is empty")
    return data


# ------------------------------------------------------------------ sales
@router.post("/m/sales/upload")
async def upload_statement(file: UploadFile = File(...), sample: bool = Query(False),
                           user: CurrentUser = Depends(merchant_user), session: AsyncSession = Depends(get_session)):
    """Paytm for Business statement (CSV / XLSX / PDF) -> daily_sales (+ raw payments) -> forecasts recomputed."""
    data = await _read(file, data_settings.sales_upload_max_mb)
    try:
        res = parse_statement(data, file.filename)
    except StatementError as e:
        raise HTTPException(422, str(e)) from e
    source = f"{'sample' if sample else 'paytm'}_{res.format}"
    up, extra = await sales.import_statement(session, user.merchant, res, file.filename, source)
    overview = await sales.sales_overview(session, user.merchant)
    return {"upload": sales.upload_dict(up), "forecasts": extra["forecasts"], "basis": overview["basis"],
            "days_of_sales": overview["days_of_sales"], "avg_daily_paise": up.summary.get("avg_daily_paise", 0)}


@router.get("/m/sales")
async def my_sales(days: int = Query(60, ge=7, le=400), user: CurrentUser = Depends(merchant_user),
                   session: AsyncSession = Depends(get_session)):
    return await sales.sales_overview(session, user.merchant, days)


class SalesEntryBody(BaseModel):
    amount_paise: int = Field(ge=100, le=1_00_00_000_00)
    day: str | None = None  # today | yesterday | day_before | YYYY-MM-DD


@router.post("/m/sales/entry")
async def sales_entry(body: SalesEntryBody, user: CurrentUser = Depends(merchant_user),
                      session: AsyncSession = Depends(get_session)):
    """Set one day's total sales (the same thing the voice command 'aaj 4200 ki bikri hui' does)."""
    try:
        day = sales.parse_day(body.day)
        r = await sales.record_entry(session, user.merchant, body.amount_paise, day, source="manual")
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return {**r, "reply_hi": sales.entry_reply(r, "hi"), "reply_en": sales.entry_reply(r, "en")}


@router.get("/m/sales/sample")
async def sample_statement(format: Literal["csv", "xlsx"] = "csv", user: CurrentUser = Depends(merchant_user)):
    """A realistic sample Paytm statement (60 days ending yesterday) for trying the upload. Generated sales."""
    from ml.samples import paytm_sample  # noqa: PLC0415  (mlpath is set up by services.common)

    end = clock.today() - timedelta(days=1)
    rows = paytm_sample.generate(end=end, days=60, seed=int(uuid.UUID(str(user.merchant.id)).int % 10_000))
    if format == "xlsx":
        body = paytm_sample.xlsx_bytes(rows, shop=user.merchant.name)
        mt = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    else:
        body, mt = paytm_sample.csv_bytes(rows), "text/csv; charset=utf-8"
    return Response(body, media_type=mt, headers={
        "Content-Disposition": f'attachment; filename="paytm_statement_sample_{end:%Y%m%d}.{format}"'})


# ------------------------------------------------------------------ bill reader
@router.post("/invoices")
async def scan_bill(image: UploadFile = File(...), user: CurrentUser = Depends(merchant_user),
                    session: AsyncSession = Depends(get_session)):
    data = await _read(image, data_settings.invoice_max_mb)
    if image.content_type and not image.content_type.startswith("image/"):
        raise HTTPException(415, "Send a photo of the bill (JPEG or PNG)")
    return await invoices.create(session, user.merchant, data, image.content_type)


@router.get("/invoices")
async def list_bills(user: CurrentUser = Depends(merchant_user), session: AsyncSession = Depends(get_session)):
    rows = (await session.execute(select(Invoice).where(Invoice.merchant_id == user.merchant.id)
                                  .order_by(Invoice.created_at.desc()).limit(20))).scalars().all()
    return [invoices.invoice_dict(r) for r in rows]


class ApplyLine(BaseModel):
    line: int
    sku_id: str | None = None
    qty_units: int = Field(ge=0, le=100_000)
    name: str | None = None


class ApplyBody(BaseModel):
    items: list[ApplyLine] | None = None


async def _invoice(session: AsyncSession, invoice_id: str, user: CurrentUser) -> Invoice:
    try:
        inv = await session.get(Invoice, uuid.UUID(invoice_id))
    except ValueError:
        inv = None
    if not inv or inv.merchant_id != user.merchant.id:
        raise HTTPException(404, "Bill not found")
    return inv


@router.get("/invoices/{invoice_id}")
async def get_bill(invoice_id: str, user: CurrentUser = Depends(merchant_user),
                   session: AsyncSession = Depends(get_session)):
    inv = await _invoice(session, invoice_id, user)
    return invoices.invoice_dict(inv, await invoices.all_skus(session))


@router.post("/invoices/{invoice_id}/apply")
async def apply_bill(invoice_id: str, body: ApplyBody | None = None, user: CurrentUser = Depends(merchant_user),
                     session: AsyncSession = Depends(get_session)):
    inv = await _invoice(session, invoice_id, user)
    edits = [x.model_dump() for x in body.items] if body and body.items is not None else None
    return await invoices.apply(session, user.merchant, inv, edits)


# ------------------------------------------------------------------ wallet (test money) + Paytm staging
class TopupBody(BaseModel):
    amount_paise: int = Field(ge=100, le=5_000_000)


@router.get("/m/wallet")
async def wallet(user: CurrentUser = Depends(merchant_user), session: AsyncSession = Depends(get_session)):
    return await paytm.wallet_overview(session, user.merchant)


@router.post("/m/wallet/topup")
async def topup(body: TopupBody, user: CurrentUser = Depends(merchant_user),
                session: AsyncSession = Depends(get_session)):
    """Test money - no real payment. Recorded, then minted as tINR through the chain outbox."""
    return await paytm.test_topup(session, user.merchant, body.amount_paise)


@router.post("/m/wallet/paytm/initiate")
async def paytm_initiate(body: TopupBody, user: CurrentUser = Depends(merchant_user),
                         session: AsyncSession = Depends(get_session)):
    return await paytm.initiate_checkout(session, user.merchant, body.amount_paise)


class LinkBody(BaseModel):
    mid: str = Field(min_length=4, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")


@router.put("/m/paytm-link")
async def paytm_link(body: LinkBody, user: CurrentUser = Depends(merchant_user),
                     session: AsyncSession = Depends(get_session)):
    return await paytm.link_mid(session, user.merchant, body.mid)


@router.post("/ingest/paytm-webhook")
async def paytm_webhook(request: Request, x_mohalla_webhook_secret: str | None = Header(default=None),
                        session: AsyncSession = Depends(get_session)):
    """Paytm payment notification (form-encoded S2S callback, or flat JSON). Auth: CHECKSUMHASH when
    PAYTM_MERCHANT_KEY is set, else the X-Mohalla-Webhook-Secret header (PAYTM_WEBHOOK_SECRET)."""
    ctype = request.headers.get("content-type", "")
    if "json" in ctype:
        try:
            raw = json.loads(await request.body() or b"{}")
        except ValueError as e:
            raise HTTPException(400, "Invalid JSON") from e
        params = raw.get("body", raw) if isinstance(raw, dict) else {}
        if isinstance(raw, dict) and isinstance(raw.get("head"), dict) and "CHECKSUMHASH" not in params:
            sig = raw["head"].get("signature") or raw["head"].get("CHECKSUMHASH")
            if sig:
                params = {**params, "CHECKSUMHASH": sig}
    else:
        params = dict((await request.form()).items())
    params = {k: v for k, v in params.items() if isinstance(v, (str, int, float)) or v is None}
    mode = paytm.check_webhook_auth(params, x_mohalla_webhook_secret)
    return await paytm.handle_webhook(session, params, mode)
