"""In-app (web) call endpoints. The audio itself goes browser <-> call worker (/web WebSocket), never via the API."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import CurrentUser, merchant_user
from ..core.config import settings
from ..core.db import get_session
from ..models import Call
from ..services import calls as svc
from ..services import web_calls as web

router = APIRouter(tags=["web calls"])


class WebCallBody(BaseModel):
    purpose: str = "assist"


async def _own_call(session: AsyncSession, user: CurrentUser, call_id: str) -> Call:
    try:
        cid = uuid.UUID(call_id)
    except ValueError:
        raise HTTPException(404, "Call not found") from None
    call = await session.get(Call, cid)
    if call is None or call.merchant_id != user.merchant.id:
        raise HTTPException(404, "Call not found")
    return call


@router.post("/m/web-call")
async def start_web_call(body: WebCallBody | None = None, user: CurrentUser = Depends(merchant_user),
                         session: AsyncSession = Depends(get_session)):
    """The merchant taps "Call Saathi (in the app)": no phone number or consent needed, they're starting it."""
    call = await web.create_web_call(session, merchant=user.merchant, purpose=(body.purpose if body else "assist"),
                                     requested_by="merchant")
    await web.mark_seen(session, user.merchant.id)
    await session.commit()
    return web.session_payload(call, user.merchant)


@router.get("/m/incoming-call")
async def incoming_call(user: CurrentUser = Depends(merchant_user), session: AsyncSession = Depends(get_session)):
    """Polled every 3 s while the app is open. Also records that the app is open (throttled)."""
    call = await web.incoming(session, user.merchant)  # (also expires a call that rang too long)
    await web.mark_seen(session, user.merchant.id)
    await session.commit()  # ends the read transaction too: costs the same as the rollback it replaces
    return {"call": svc.call_dict(call, user.merchant) if call else None,
            "ring_seconds": settings.web_call_ring_seconds}


@router.post("/calls/{call_id}/web-accept")
async def web_accept(call_id: str, user: CurrentUser = Depends(merchant_user),
                     session: AsyncSession = Depends(get_session)):
    call = await _own_call(session, user, call_id)
    call = await web.accept(session, call)
    await session.commit()
    return web.session_payload(call, user.merchant)


@router.post("/calls/{call_id}/web-decline")
async def web_decline(call_id: str, user: CurrentUser = Depends(merchant_user),
                      session: AsyncSession = Depends(get_session)):
    call = await _own_call(session, user, call_id)
    call = await web.decline(session, call)
    await session.commit()
    return svc.call_dict(call, user.merchant)
