"""Telegram bot status, test alert, and webhook endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import CurrentUser, current_user
from ..core.db import get_session
from ..models import TelegramSubscription
from ..services import telegram

router = APIRouter(prefix="/telegram", tags=["telegram"])


class TestAlertBody(BaseModel):
    message: str | None = None


@router.get("/status")
async def telegram_status(user: CurrentUser = Depends(current_user), session: AsyncSession = Depends(get_session)):
    total = (
        await session.execute(select(func.count(TelegramSubscription.id)).where(TelegramSubscription.is_active.is_(True)))
    ).scalar_one()

    payload = ""
    if user.role == "merchant" and user.merchant:
        payload = f"m_{user.merchant.id}"
    elif user.role == "distributor" and user.distributor:
        payload = f"d_{user.distributor.id}"
    elif user.role == "ops":
        payload = "ops"

    return {
        "enabled": telegram.enabled(),
        "bot_username": telegram.bot_username(),
        "deep_link": telegram.deep_link(payload),
        "active_subscribers": int(total or 0),
    }


@router.post("/test")
async def telegram_test(
    body: TestAlertBody | None = None,
    user: CurrentUser = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    if not telegram.enabled():
        return {"ok": False, "sent": 0, "reason": "TELEGRAM_BOT_TOKEN not configured"}
    subs = (
        await session.execute(select(TelegramSubscription).where(TelegramSubscription.is_active.is_(True)))
    ).scalars().all()
    custom = (body.message or "").strip() if body else ""
    hi = custom or f"🔔 <b>Paytm Mohalla टेस्ट अलर्ट</b>\n{user.profile.display_name or user.role} की तरफ़ से लाइव नोटिफिकेशन।"
    en = custom or f"🔔 <b>Paytm Mohalla Test Alert</b>\nLive notification triggered by {user.profile.display_name or user.role}."
    sent = await telegram._broadcast(list(subs), hi, en)
    return {"ok": True, "sent": sent}


@router.post("/webhook")
async def telegram_webhook(request: Request, session: AsyncSession = Depends(get_session)):
    if not telegram.enabled():
        return {"ok": False}
    update = await request.json()
    await telegram.handle_update(session, update)
    return {"ok": True}
