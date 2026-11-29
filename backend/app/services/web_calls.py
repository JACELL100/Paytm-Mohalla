"""In-app ("web") calls: the browser talks to the same voice agent as a phone call, over a raw-PCM WebSocket.

Flow (see calling/README.md, "Web calls"):
  merchant taps "Call Saathi"   POST /m/web-call            -> call (status dialing) + ws_url + token
  ops / scheduler rings the app POST /calls {channel:'web'}  -> call (status ringing)
  the app polls                 GET  /m/incoming-call        -> the ringing call (and marks the app as open)
  merchant accepts              POST /calls/{id}/web-accept  -> status dialing + ws_url + token
  merchant declines             POST /calls/{id}/web-decline -> no_answer ("Call declined")
  nobody answers in WEB_CALL_RING_SECONDS                     -> no_answer (+ context.phone_fallback if the shop
                                                                 has a phone with consent: ops may offer a call)
  browser connects to the worker's /web with the token       -> agent sets in_call; completed when it ends.
Web calls are never in status 'queued', and the worker's claim loop skips channel='web' anyway.

Token = "<expiry unix>.<hex HMAC-SHA256(WEB_CALL_SECRET, '<call id>|<expiry>')>", checked by the worker.
"""

from __future__ import annotations

import hashlib
import hmac
import time
import uuid
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.config import settings
from ..models import Call, Merchant, MerchantPresence
from . import calls as svc

WEB_NUMBER = "web"  # calls.to_number for web calls (never collides with a phone number's dedupe)
DEV_SECRET = "mohalla-dev-web-call-secret"
DECLINED = "Call declined"
NOT_ANSWERED = "Not answered in the app"
NEVER_CONNECTED = "The app never connected to the call"
PRESENCE_WRITE_S = 30  # presence is written at most this often per merchant (it's polled every 3 s)
APP_OPEN_S = 120  # seen this recently = the app is open (the scheduler then rings the app, not the phone)

_presence_written: dict[uuid.UUID, float] = {}


# ------------------------------------------------------------------ tokens
def _secret() -> bytes:
    return (settings.web_call_secret or DEV_SECRET).encode()


def make_token(call_id: uuid.UUID | str, ttl_s: int | None = None, now: float | None = None) -> str:
    exp = int((now or time.time()) + (ttl_s if ttl_s is not None else settings.web_call_token_minutes * 60))
    sig = hmac.new(_secret(), f"{call_id}|{exp}".encode(), hashlib.sha256).hexdigest()
    return f"{exp}.{sig}"


def check_token(call_id: uuid.UUID | str, token: str | None, now: float | None = None) -> bool:
    try:
        exp_s, sig = str(token or "").split(".", 1)
        exp = int(exp_s)
    except ValueError:
        return False
    if exp < (now or time.time()):
        return False
    want = hmac.new(_secret(), f"{call_id}|{exp}".encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(want, sig)


def session_payload(call: Call, merchant: Merchant | None) -> dict:
    return {"call": svc.call_dict(call, merchant), "ws_url": settings.web_call_ws_url, "token": make_token(call.id)}


# ------------------------------------------------------------------ creating
async def live_web_call(session: AsyncSession, merchant_id: uuid.UUID) -> Call | None:
    q = (select(Call).where(Call.merchant_id == merchant_id, Call.channel == "web",
                            Call.status.in_(("ringing", "dialing", "in_call")))
         .order_by(Call.created_at.desc()).limit(1))
    return (await session.execute(q)).scalars().first()


async def create_web_call(session: AsyncSession, *, merchant: Merchant, purpose: str, requested_by: str,
                          context: dict | None = None, lang: str | None = None) -> Call:
    """requested_by='merchant': they started it (status dialing: they're connecting now).
    Anyone else: the app rings (status ringing) until they accept, decline or WEB_CALL_RING_SECONDS pass."""
    if purpose not in svc.PURPOSES:
        raise HTTPException(422, f"purpose must be one of {', '.join(svc.PURPOSES)}")
    await expire_web_calls(session, merchant.id)
    existing = await live_web_call(session, merchant.id)
    if existing is not None:
        if requested_by == "merchant" and existing.status == "ringing":
            # they tapped "Call Saathi" while we were ringing them: just pick that call up
            return await accept(session, existing)
        if existing.status in ("ringing", "dialing") or requested_by != "merchant":
            return existing
        raise HTTPException(409, "You're already on a call with Saathi")
    contact = await svc.get_contact(session, merchant.id)
    lang = lang or (contact.call_lang if contact else None) or merchant.lang
    now = svc.utcnow()
    ctx = dict(context or {})
    if requested_by == "merchant":
        ctx["accepted_at"] = now.isoformat()
    call = Call(merchant_id=merchant.id, to_number=WEB_NUMBER, purpose=purpose, channel="web",
                lang=lang if lang in ("hi", "en") else "hi", context=ctx, requested_by=requested_by,
                status="dialing" if requested_by == "merchant" else "ringing", attempts=1,
                created_at=now, updated_at=now)
    session.add(call)
    await session.flush()
    return call


# ------------------------------------------------------------------ answering
async def accept(session: AsyncSession, call: Call) -> Call:
    await expire_web_calls(session, call.merchant_id)
    await session.refresh(call)
    if call.channel != "web":
        raise HTTPException(409, "This isn't an in-app call")
    if call.status == "dialing":
        return call  # accepted twice (double tap / two tabs): same call
    if call.status != "ringing":
        raise HTTPException(409, "This call has already ended")
    now = svc.utcnow()
    call.status, call.updated_at = "dialing", now
    call.context = {**(call.context or {}), "accepted_at": now.isoformat()}
    return call


async def decline(session: AsyncSession, call: Call) -> Call:
    if call.channel != "web":
        raise HTTPException(409, "This isn't an in-app call")
    if call.status in ("ringing", "dialing"):
        now = svc.utcnow()
        call.status, call.error, call.ended_at, call.updated_at = "no_answer", DECLINED, now, now
    return call


async def incoming(session: AsyncSession, merchant: Merchant) -> Call | None:
    """The call ringing in this merchant's app right now (not ones they started themselves)."""
    await expire_web_calls(session, merchant.id)
    q = (select(Call).where(Call.merchant_id == merchant.id, Call.channel == "web", Call.status == "ringing")
         .order_by(Call.created_at.desc()).limit(1))
    return (await session.execute(q)).scalars().first()


async def expire_web_calls(session: AsyncSession, merchant_id: uuid.UUID | None = None) -> int:
    """Ringing longer than WEB_CALL_RING_SECONDS -> no_answer (offer a phone call when the shop allows one);
    accepted but the browser never connected within a minute -> failed."""
    now = svc.utcnow()
    ring_cut = now - timedelta(seconds=settings.web_call_ring_seconds)
    conn_cut = now - timedelta(seconds=60)
    q = select(Call).where(Call.channel == "web", Call.status.in_(("ringing", "dialing")), Call.updated_at < ring_cut)
    if merchant_id is not None:
        q = q.where(Call.merchant_id == merchant_id)
    n = 0
    for c in (await session.execute(q)).scalars().all():
        if c.status == "ringing":
            contact = await svc.get_contact(session, c.merchant_id) if c.merchant_id else None
            c.status, c.error = "no_answer", NOT_ANSWERED
            if contact is not None and contact.call_consent_at is not None:
                c.context = {**(c.context or {}), "phone_fallback": True}
        elif c.updated_at < conn_cut:
            c.status, c.error = "failed", NEVER_CONNECTED
        else:
            continue
        c.ended_at = c.updated_at = now
        n += 1
    if n:
        await session.flush()
    return n


# ------------------------------------------------------------------ presence
async def mark_seen(session: AsyncSession, merchant_id: uuid.UUID) -> bool:
    """Remember that the app is open. Throttled in-process: one write per PRESENCE_WRITE_S per merchant."""
    t = time.monotonic()
    if t - _presence_written.get(merchant_id, -1e9) < PRESENCE_WRITE_S:
        return False
    _presence_written[merchant_id] = t
    row = await session.get(MerchantPresence, merchant_id)
    if row is None:
        session.add(MerchantPresence(merchant_id=merchant_id, seen_at=svc.utcnow()))
    else:
        row.seen_at = svc.utcnow()
    return True


async def app_open(session: AsyncSession, merchant_id: uuid.UUID) -> bool:
    row = await session.get(MerchantPresence, merchant_id)
    return row is not None and (svc.utcnow() - row.seen_at) < timedelta(seconds=APP_OPEN_S)
