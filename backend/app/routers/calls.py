"""Phone-call endpoints. The API queues calls; the call worker on the laptop places them (see app/calling)."""

from __future__ import annotations

import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import CurrentUser, current_user, distributor_or_ops, merchant_user, ops_user
from ..core.db import get_session
from ..models import Call, Issue, Merchant, MerchantContact, Pool, WorkerStatus
from ..services import calls as svc

router = APIRouter(tags=["calls"])


def _uuid(s: str | None) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(s)) if s else None
    except ValueError:
        return None


class ContactBody(BaseModel):
    phone: str = Field(min_length=8, max_length=20)
    consent: bool
    lang: str | None = None


class CallBody(BaseModel):
    purpose: str = "test"
    merchant_id: str | None = None
    to_number: str | None = None
    consent_confirmed: bool = False  # required when calling a raw number
    lang: str | None = None
    context: dict | None = None
    channel: str = "pstn"  # pstn = phone call via the SIM; web = rings the merchant's app (no phone needed)


class IssueBody(BaseModel):
    pool_id: str
    kind: str = "delayed"
    note: str = ""
    eta: str | None = None


# ------------------------------------------------------------------ merchant
@router.get("/m/contact")
async def get_contact(user: CurrentUser = Depends(merchant_user), session: AsyncSession = Depends(get_session)):
    return svc.contact_dict(await svc.get_contact(session, user.merchant.id))


@router.put("/m/contact")
async def put_contact(body: ContactBody, user: CurrentUser = Depends(merchant_user),
                      session: AsyncSession = Depends(get_session)):
    c = await svc.set_contact(session, user.merchant, body.phone, body.consent, body.lang)
    await session.commit()
    return svc.contact_dict(c)


@router.post("/m/call-me")
async def call_me(user: CurrentUser = Depends(merchant_user), session: AsyncSession = Depends(get_session)):
    """The merchant asks the assistant to phone them (that request is their consent for this call)."""
    call = await svc.queue_call(session, purpose="assist", requested_by="merchant", merchant=user.merchant,
                                enforce_hours=False)
    await session.commit()
    return svc.call_dict(call, user.merchant)


# ------------------------------------------------------------------ calls
async def _visible(session: AsyncSession, user: CurrentUser, call: Call) -> bool:
    if user.role == "ops":
        return True
    if user.role == "merchant":
        return call.merchant_id == user.merchant.id
    if user.role == "distributor" and user.distributor and call.issue_id:
        issue = await session.get(Issue, call.issue_id)
        return bool(issue and issue.distributor_id == user.distributor.id)
    return False


@router.get("/calls")
async def list_calls(status: str | None = None, issue_id: str | None = None, limit: int = 30,
                     user: CurrentUser = Depends(current_user), session: AsyncSession = Depends(get_session)):
    q = select(Call).order_by(Call.created_at.desc()).limit(min(max(limit, 1), 100))
    if user.role == "merchant":
        q = q.where(Call.merchant_id == user.merchant.id)
    elif user.role == "distributor":
        if not user.distributor:
            return []
        mine = select(Issue.id).where(Issue.distributor_id == user.distributor.id)
        q = q.where(Call.issue_id.in_(mine))
    elif user.role != "ops":
        raise HTTPException(403, "Not allowed")
    if status:
        q = q.where(Call.status.in_(status.split(",")))
    if iid := _uuid(issue_id):
        q = q.where(Call.issue_id == iid)
    rows = (await session.execute(q)).scalars().all()
    mids = {c.merchant_id for c in rows if c.merchant_id}
    ms = {m.id: m for m in (await session.execute(select(Merchant).where(Merchant.id.in_(mids)))).scalars()} if mids else {}
    return [svc.call_dict(c, ms.get(c.merchant_id)) for c in rows]


@router.get("/calls/contacts")
async def contacts(user: CurrentUser = Depends(ops_user), session: AsyncSession = Depends(get_session)):
    """Shops that saved a phone number (ops picks who to call)."""
    from ..services.live import real_merchants  # live mode: real shops only

    rows = (await session.execute(select(MerchantContact, Merchant).join(Merchant, Merchant.id == MerchantContact.merchant_id)
                                  .where(real_merchants()).order_by(MerchantContact.updated_at.desc()).limit(100))).all()
    return [{"merchant": {"id": str(m.id), "name": m.name, "owner_name": m.owner_name, "area_name": m.area_name},
             **svc.contact_dict(c), "phone": None} for c, m in rows]


@router.get("/calls/gateway")
async def gateway_status(user: CurrentUser = Depends(current_user), session: AsyncSession = Depends(get_session)):
    """Is the phone line online? Comes from the call worker's heartbeat (stale after 30 s = offline)."""
    ws = await session.get(WorkerStatus, 1)
    if ws is None:
        return {"online": False, "phone_connected": False, "reason": "Call worker has never connected",
                "updated_at": None}
    fresh = (svc.utcnow() - ws.updated_at) < timedelta(seconds=30)
    d = ws.data or {}
    return {"online": fresh, "phone_connected": fresh and bool(d.get("phone_connected")),
            "audio_ready": fresh and bool(d.get("audio_ready")), "device": d.get("device"),
            "health": d.get("health"), "reason": None if fresh else "Call worker is not running",
            "active_call_id": d.get("active_call_id") if fresh else None, "updated_at": ws.updated_at.isoformat()}


@router.get("/calls/{call_id}")
async def get_call(call_id: str, user: CurrentUser = Depends(current_user),
                   session: AsyncSession = Depends(get_session)):
    call = await session.get(Call, _uuid(call_id)) if _uuid(call_id) else None
    if call is None or not await _visible(session, user, call):
        raise HTTPException(404, "Call not found")
    m = await session.get(Merchant, call.merchant_id) if call.merchant_id else None
    return svc.call_dict(call, m, await svc.turns(session, call.id))


@router.post("/calls")
async def place_call(body: CallBody, user: CurrentUser = Depends(ops_user),
                     session: AsyncSession = Depends(get_session)):
    m = None
    if body.merchant_id:
        m = await session.get(Merchant, _uuid(body.merchant_id)) if _uuid(body.merchant_id) else None
        if m is None:
            raise HTTPException(404, "Merchant not found")
    elif body.to_number and not body.consent_confirmed:
        raise HTTPException(422, "Confirm that the person agreed to receive this call")
    if body.channel == "web":
        from ..services import web_calls

        if m is None:
            raise HTTPException(422, "An in-app call needs a merchant_id")
        call = await web_calls.create_web_call(session, merchant=m, purpose=body.purpose, requested_by="ops",
                                               context=body.context, lang=body.lang)
        await session.commit()
        return svc.call_dict(call, m)
    call = await svc.queue_call(session, purpose=body.purpose, requested_by="ops", merchant=m,
                                to_number=body.to_number, context=body.context, lang=body.lang, enforce_hours=False)
    await session.commit()
    return svc.call_dict(call, m)


@router.post("/calls/{call_id}/cancel")
async def cancel_call(call_id: str, user: CurrentUser = Depends(current_user),
                      session: AsyncSession = Depends(get_session)):
    call = await session.get(Call, _uuid(call_id)) if _uuid(call_id) else None
    if call is None or not await _visible(session, user, call) or user.role == "distributor":
        raise HTTPException(404, "Call not found")
    await svc.cancel(session, call)
    await session.commit()
    m = await session.get(Merchant, call.merchant_id) if call.merchant_id else None
    return svc.call_dict(call, m)


# ------------------------------------------------------------------ issues (distributor side)
@router.post("/d/issues")
async def report_issue(body: IssueBody, user: CurrentUser = Depends(distributor_or_ops),
                       session: AsyncSession = Depends(get_session)):
    pool = await session.get(Pool, _uuid(body.pool_id)) if _uuid(body.pool_id) else None
    if pool is None:
        raise HTTPException(404, "Pool not found")
    if user.role == "distributor" and (not user.distributor or pool.distributor_id != user.distributor.id):
        raise HTTPException(403, "This isn't your pool")
    issue, placed, skipped = await svc.report_issue(session, pool=pool, kind=body.kind, note=body.note, eta=body.eta,
                                                    distributor=user.distributor, requested_by=user.role)
    await session.commit()
    ms = {m.id: m for m in (await session.execute(select(Merchant).where(
        Merchant.id.in_({c.merchant_id for c in placed if c.merchant_id})))).scalars()} if placed else {}
    return {"issue": svc.issue_dict(issue), "calls": [svc.call_dict(c, ms.get(c.merchant_id)) for c in placed],
            "skipped": skipped}


@router.get("/d/issues")
async def list_issues(user: CurrentUser = Depends(distributor_or_ops), session: AsyncSession = Depends(get_session)):
    q = select(Issue).order_by(Issue.created_at.desc()).limit(30)
    if user.role == "distributor" and user.distributor:
        q = q.where(or_(Issue.distributor_id == user.distributor.id))
    return [svc.issue_dict(i) for i in (await session.execute(q)).scalars()]
