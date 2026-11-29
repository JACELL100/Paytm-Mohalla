"""Delivery QR on-chain endpoints (docs/API_CONTRACT.md "Delivery QR (on-chain)").
Errors are `{"detail": message, "code": code}`."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import CurrentUser, distributor_or_ops, merchant_user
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
    return await svc.my_identity(session, user.merchant)


@router.get("/verify/{voucher_hash}")
async def verify(voucher_hash: str, session: AsyncSession = Depends(get_session)):
    try:
        return await svc.verify(session, voucher_hash)
    except svc.VoucherError as e:
        return _fail(e)
