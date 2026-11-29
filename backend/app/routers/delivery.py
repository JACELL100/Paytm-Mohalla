"""Delivery QR on-chain endpoints (docs/API_CONTRACT.md "Delivery QR (on-chain)").
Errors are `{"detail": message, "code": code}`."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import CurrentUser, distributor_or_ops, merchant_user, ops_user
from ..core.db import get_session
from ..services import delivery as svc

router = APIRouter(tags=["delivery"])


def _fail(e: svc.VoucherError) -> JSONResponse:
    return JSONResponse(status_code=e.status, content={"detail": e.message, "code": e.code})


class IssueBody(BaseModel):
    pool_id: str
    merchant_id: str


class ScanBody(BaseModel):
    qr: str = Field(max_length=400)


class DecideBody(BaseModel):
    qr: str = Field(max_length=400)
    decision: str
    cases_received: int | None = Field(default=None, ge=0, le=100_000)
    note: str | None = Field(default=None, max_length=1000)


def _dist_id(user: CurrentUser):
    return user.distributor.id if user.role == "distributor" and user.distributor else None


@router.post("/d/vouchers")
async def issue_voucher(body: IssueBody, user: CurrentUser = Depends(distributor_or_ops),
                        session: AsyncSession = Depends(get_session)):
    try:
        v = await svc.issue(session, user, body.pool_id, body.merchant_id)
    except svc.VoucherError as e:
        return _fail(e)
    out = await svc.one(session, v)
    await session.commit()
    return out


@router.get("/d/vouchers")
async def list_dist_vouchers(pool_id: str | None = None, status: str | None = None,
                             user: CurrentUser = Depends(distributor_or_ops),
                             session: AsyncSession = Depends(get_session)):
    vs = await svc.list_for(session, distributor_id=_dist_id(user), pool_id=svc._uuid(pool_id) if pool_id else None,
                            status=status)
    out = await svc.serialize(session, vs)
    await session.commit()
    return out


@router.post("/d/vouchers/{voucher_hash}/cancel")
async def cancel_voucher(voucher_hash: str, user: CurrentUser = Depends(distributor_or_ops),
                         session: AsyncSession = Depends(get_session)):
    try:
        v = await svc.cancel(session, user, voucher_hash)
    except svc.VoucherError as e:
        return _fail(e)
    return await svc.one(session, v)


@router.get("/m/vouchers")
async def my_vouchers(status: Literal["pending", "all"] = Query("pending"), user: CurrentUser = Depends(merchant_user),
                      session: AsyncSession = Depends(get_session)):
    vs = await svc.list_for(session, merchant_id=user.merchant.id, pending_only=status == "pending")
    out = await svc.serialize(session, vs)
    await session.commit()
    return out


@router.post("/m/vouchers/scan")
async def scan(body: ScanBody, user: CurrentUser = Depends(merchant_user), session: AsyncSession = Depends(get_session)):
    try:
        return await svc.scan(session, user.merchant, body.qr)
    except svc.VoucherError as e:
        return _fail(e)


@router.post("/m/vouchers/decide")
async def decide(body: DecideBody, user: CurrentUser = Depends(merchant_user),
                 session: AsyncSession = Depends(get_session)):
    try:
        return await svc.decide(session, user.merchant, body.qr, body.decision, body.cases_received, body.note)
    except svc.VoucherError as e:
        await session.rollback()
        return _fail(e)


@router.get("/m/identity")
async def my_identity(user: CurrentUser = Depends(merchant_user), session: AsyncSession = Depends(get_session)):
    try:
        return await svc.my_identity(session, user.merchant)
    except svc.VoucherError as e:
        return _fail(e)


# ------------------------------------------------------------------ ops: "Delivery proofs"
@router.get("/ops/vouchers")
async def ops_vouchers(status: str | None = None, pool_id: str | None = None, merchant_id: str | None = None,
                       limit: int = Query(200, ge=1, le=500), user: CurrentUser = Depends(ops_user),
                       session: AsyncSession = Depends(get_session)):
    vs = await svc.list_for(session, pool_id=svc._uuid(pool_id) if pool_id else None,
                            merchant_id=svc._uuid(merchant_id) if merchant_id else None, status=status, limit=limit,
                            live_only=True)
    out = await svc.serialize(session, vs)
    await session.commit()
    return out


@router.get("/ops/vouchers/stats")
async def ops_voucher_stats(user: CurrentUser = Depends(ops_user), session: AsyncSession = Depends(get_session)):
    return await svc.stats(session)


@router.post("/ops/identities/backfill")
async def ops_backfill_identities(limit: int = Query(50, ge=1, le=200), user: CurrentUser = Depends(ops_user),
                                  session: AsyncSession = Depends(get_session)):
    return await svc.backfill_identities(session, limit)


@router.get("/verify/{voucher_hash}")
async def verify(voucher_hash: str, session: AsyncSession = Depends(get_session)):
    try:
        return await svc.verify(session, voucher_hash)
    except svc.VoucherError as e:
        return _fail(e)
