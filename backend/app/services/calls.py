"""Outbound AI phone calls: queueing rules, issue fan-out and call scripts.

The API only *queues* calls in the `calls` table. The call worker (app.calling.worker, on the laptop next to
the OpenLine SIM gateway) claims them, dials through the phone and runs the conversation. Calls use real
wall-clock time, not the demo clock: they ring real phones.

Rules (also in the plan, section 4.4):
- only numbers with recorded consent (a merchant asking for a call counts as consent);
- system calls only between CALL_HOURS_START and CALL_HOURS_END, India time;
- at most CALL_MAX_ATTEMPTS attempts; the agent says it is an AI in its first sentence;
- money never moves on a call without the merchant saying yes to a prepared action, under a limit.
"""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.config import settings
from ..models import Call, CallTurn, Distributor, Issue, Merchant, MerchantContact, Pool, PoolCommitment, Sku

IST = timezone(timedelta(hours=5, minutes=30))
ACTIVE = ("queued", "dialing", "ringing", "in_call")
FINAL = ("completed", "no_answer", "failed", "cancelled")
PURPOSES = ("issue", "pool_closing", "delivery", "repayment", "assist", "test")
ISSUE_KINDS = {
    "delayed": ("डिलीवरी में देरी", "delivery is delayed"),
    "short_stock": ("माल कम है", "the distributor is short on stock"),
    "cannot_deliver": ("डिलीवरी नहीं हो पाएगी", "the distributor can't deliver"),
    "other": ("एक समस्या है", "there is a problem"),
}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def normalize_phone(raw: str) -> str:
    """Indian numbers to E.164. Accepts '98765 43210', '+91-98765-43210', '09876543210'."""
    digits = re.sub(r"[^\d+]", "", raw or "")
    if digits.startswith("+"):
        num = "+" + re.sub(r"\D", "", digits)
    else:
        d = re.sub(r"\D", "", digits).lstrip("0")
        num = "+91" + d if len(d) == 10 else "+" + d
    if not re.fullmatch(r"\+\d{10,15}", num) or (num.startswith("+91") and len(num) != 13):
        raise HTTPException(422, "Enter a valid phone number, e.g. +91 98765 43210")
    return num


def mask(num: str) -> str:
    return num[:-6] + "••••" + num[-2:] if len(num) > 8 else num


def within_hours(now: datetime | None = None) -> bool:
    h = (now or utcnow()).astimezone(IST).hour
    return settings.call_hours_start <= h < settings.call_hours_end


# ------------------------------------------------------------------ contacts
async def get_contact(session: AsyncSession, merchant_id: uuid.UUID) -> MerchantContact | None:
    return await session.get(MerchantContact, merchant_id)


async def set_contact(session: AsyncSession, m: Merchant, phone: str, consent: bool, lang: str | None) -> MerchantContact:
    c = await get_contact(session, m.id)
    num = normalize_phone(phone)
    now = utcnow()
    if c is None:
        c = MerchantContact(merchant_id=m.id, phone=num, call_lang=lang or m.lang or "hi", updated_at=now)
        session.add(c)
    c.phone = num
    if lang in ("hi", "en"):
        c.call_lang = lang
    c.call_consent_at = (c.call_consent_at or now) if consent else None
    c.updated_at = now
    return c


def contact_dict(c: MerchantContact | None) -> dict:
    if c is None:
        return {"phone": None, "phone_masked": None, "consent": False, "consent_at": None, "lang": "hi"}
    return {"phone": c.phone, "phone_masked": mask(c.phone), "consent": c.call_consent_at is not None,
            "consent_at": c.call_consent_at.isoformat() if c.call_consent_at else None, "lang": c.call_lang}


# ------------------------------------------------------------------ queueing
async def queue_call(session: AsyncSession, *, purpose: str, requested_by: str, merchant: Merchant | None = None,
                     to_number: str | None = None, context: dict | None = None, issue_id: uuid.UUID | None = None,
                     lang: str | None = None, enforce_hours: bool = True) -> Call:
    if purpose not in PURPOSES:
        raise HTTPException(422, f"purpose must be one of {', '.join(PURPOSES)}")
    contact = await get_contact(session, merchant.id) if merchant else None
    if merchant is not None:
        if contact is None:
            raise HTTPException(409, f"{merchant.name} hasn't added a phone number yet")
        if contact.call_consent_at is None and requested_by != "merchant":
            raise HTTPException(409, f"{merchant.name} hasn't agreed to receive calls")
        number = contact.phone
        lang = lang or contact.call_lang
    elif to_number:
        number = normalize_phone(to_number)
    else:
        raise HTTPException(422, "Give a merchant or a number to call")
    if enforce_hours and requested_by in ("system", "distributor") and not within_hours():
        raise HTTPException(409, f"Calls are only placed between {settings.call_hours_start}:00 and "
                                 f"{settings.call_hours_end}:00 India time")
    # one live call per number and purpose: return the existing one instead of ringing twice
    q = select(Call).where(Call.to_number == number, Call.status.in_(ACTIVE), Call.purpose == purpose)
    if issue_id:
        q = q.where(Call.issue_id == issue_id)
    existing = (await session.execute(q)).scalars().first()
    if existing:
        return existing
    now = utcnow()
    call = Call(merchant_id=merchant.id if merchant else None, to_number=number, purpose=purpose,
                lang=lang if lang in ("hi", "en") else "hi", context=context or {}, issue_id=issue_id,
                requested_by=requested_by, status="queued", created_at=now, updated_at=now)
    session.add(call)
    await session.flush()
    return call


async def cancel(session: AsyncSession, call: Call) -> Call:
    if call.status in ("queued",) or (call.channel == "web" and call.status in ("ringing", "dialing")):
        call.status, call.updated_at = "cancelled", utcnow()  # (a web call not connected yet: nothing to hang up)
        if call.channel == "web":
            call.ended_at = call.updated_at
    elif call.status in ("dialing", "ringing", "in_call"):
        call.context = {**(call.context or {}), "hangup_requested": True}
        call.updated_at = utcnow()
    return call


async def turns(session: AsyncSession, call_id: uuid.UUID) -> list[CallTurn]:
    return list((await session.execute(select(CallTurn).where(CallTurn.call_id == call_id)
                                       .order_by(CallTurn.id))).scalars().all())


def call_dict(call: Call, merchant: Merchant | None = None, ts: list[CallTurn] | None = None) -> dict:
    d = {
        "id": str(call.id), "purpose": call.purpose, "status": call.status, "channel": call.channel,
        "to_masked": mask(call.to_number), "lang": call.lang,
        "merchant": {"id": str(merchant.id), "name": merchant.name, "owner_name": merchant.owner_name}
        if merchant else None,
        "context": {k: v for k, v in (call.context or {}).items() if not k.startswith("_")},
        "outcome": call.outcome or {}, "error": call.error, "attempts": call.attempts,
        "issue_id": str(call.issue_id) if call.issue_id else None, "requested_by": call.requested_by,
        "created_at": call.created_at.isoformat(), "answered_at": call.answered_at.isoformat() if call.answered_at else None,
        "ended_at": call.ended_at.isoformat() if call.ended_at else None,
        "duration_seconds": int((call.ended_at - call.answered_at).total_seconds())
        if call.answered_at and call.ended_at else None,
    }
    if ts is not None:
        d["turns"] = [{"role": t.role, "text": t.text, "at": t.at.isoformat()} for t in ts]
    return d


# ------------------------------------------------------------------ issues
async def pool_context(session: AsyncSession, pool: Pool) -> dict:
    sku = await session.get(Sku, pool.sku_id)
    dist = await session.get(Distributor, pool.distributor_id)
    return {"pool_id": str(pool.id), "sku": sku.name if sku else "", "sku_hi": (sku.name_hi if sku else "") or "",
            "distributor": dist.name if dist else "", "target_cases": pool.target_cases,
            "committed_cases": pool.committed_cases, "status": pool.status}


async def report_issue(session: AsyncSession, *, pool: Pool, kind: str, note: str, eta: str | None,
                       distributor: Distributor | None, requested_by: str) -> tuple[Issue, list[Call], list[str]]:
    """Record the issue, then queue a call to every member shop that agreed to calls."""
    if kind not in ISSUE_KINDS:
        raise HTTPException(422, f"kind must be one of {', '.join(ISSUE_KINDS)}")
    ctx = await pool_context(session, pool)
    issue = Issue(pool_id=pool.id, distributor_id=distributor.id if distributor else pool.distributor_id, kind=kind,
                  note=note.strip()[:500], eta=(eta or "").strip()[:80] or None, context=ctx, responses={},
                  created_at=utcnow())
    session.add(issue)
    await session.flush()
    members = (await session.execute(select(PoolCommitment.merchant_id, PoolCommitment.cases)
                                     .where(PoolCommitment.pool_id == pool.id))).all()
    placed, skipped = [], []
    for mid, cases in members:
        m = await session.get(Merchant, mid)
        try:
            c = await queue_call(session, purpose="issue", requested_by=requested_by, merchant=m, issue_id=issue.id,
                                 context={**ctx, "issue_kind": kind, "note": issue.note, "eta": issue.eta,
                                          "cases": cases}, enforce_hours=requested_by != "ops")
            placed.append(c)
        except HTTPException as e:
            skipped.append(f"{m.name if m else mid}: {e.detail}")
    return issue, placed, skipped


def issue_dict(i: Issue) -> dict:
    return {"id": str(i.id), "pool_id": str(i.pool_id) if i.pool_id else None, "kind": i.kind,
            "kind_label": ISSUE_KINDS.get(i.kind, ("", i.kind))[1], "note": i.note, "eta": i.eta,
            "context": i.context, "responses": i.responses, "created_at": i.created_at.isoformat(),
            "resolved_at": i.resolved_at.isoformat() if i.resolved_at else None}


# ------------------------------------------------------------------ scripts
def opening_line(call: Call, owner: str | None) -> str:
    """First sentence, spoken the moment the call is answered (no LLM wait). Always discloses the AI."""
    ctx = call.context or {}
    name = (owner or "").split(" ")[0]
    if call.lang == "en":
        hello = f"Hello{(' ' + name + 'ji') if name else ''}, this is Mohalla Saathi, the AI assistant from Paytm Mohalla. "
        lines = {
            "issue": f"I'm calling about your {ctx.get('sku', '')} order: {ISSUE_KINDS.get(ctx.get('issue_kind'), ISSUE_KINDS['other'])[1]}"
                     + (f", new time is {ctx['eta']}" if ctx.get("eta") else "") + ". Would you like to wait, or take a refund?",
            "pool_closing": f"The {ctx.get('sku', '')} pool near you closes soon. Would you like to join?",
            "delivery": f"Your {ctx.get('sku', '')} delivery is coming today. Will the shop be open?",
            "repayment": "A reminder about your Pool Credit instalment. Do you have any questions?",
            "test": "This is a test call to check that calling works. Please say something.",
        }
        return hello + lines.get(call.purpose, "How can I help you today?")
    hello = f"नमस्ते {(name + ' ') if name else ''}जी, मैं मोहल्ला साथी बोल रही हूँ, पेटीएम मोहल्ला की AI सहायक। "
    kind_hi = ISSUE_KINDS.get(ctx.get("issue_kind"), ISSUE_KINDS["other"])[0]
    lines = {
        "issue": f"आपके {ctx.get('sku_hi') or ctx.get('sku', '')} ऑर्डर में {kind_hi}"
                 + (f", नया समय {ctx['eta']} है" if ctx.get("eta") else "") + "। क्या आप इंतज़ार करेंगे, या पैसे वापस चाहिए?",
        "pool_closing": f"आपके पास का {ctx.get('sku_hi') or ctx.get('sku', '')} पूल जल्दी बंद होने वाला है। क्या आप जुड़ना चाहेंगे?",
        "delivery": f"आपकी {ctx.get('sku_hi') or ctx.get('sku', '')} डिलीवरी आज आ रही है। क्या दुकान खुली रहेगी?",
        "repayment": "आपकी पूल क्रेडिट की किस्त के बारे में याद दिलाना था। कोई सवाल है?",
        "test": "यह एक टेस्ट कॉल है, यह जाँचने के लिए कि कॉलिंग काम कर रही है। कृपया कुछ बोलिए।",
    }
    return hello + lines.get(call.purpose, "बताइए, मैं आपकी क्या मदद कर सकती हूँ?")


def purpose_brief(call: Call) -> str:
    """What the LLM should get done on this call."""
    ctx = call.context or {}
    return {
        "issue": f"The distributor reported: {ISSUE_KINDS.get(ctx.get('issue_kind'), ISSUE_KINDS['other'])[1]}. "
                 f"Note: {ctx.get('note') or '-'}. New time: {ctx.get('eta') or 'unknown'}. Order: {ctx.get('cases')} cases "
                 f"of {ctx.get('sku')} from {ctx.get('distributor')}. Find out if the shopkeeper wants to WAIT, get a "
                 "REFUND (their money is safe in escrow and is returned if the order isn't delivered), or wants a "
                 "CALLBACK from a person. Call record_outcome with the choice, then say goodbye and call end_call.",
        "pool_closing": "A pool near them is closing soon. Offer it; if they want to join, use propose_commit and ask them "
                        "to say haan to confirm. Record the outcome.",
        "delivery": "Their delivery is today. Confirm the shop will be open and note any timing constraint. Record it.",
        "repayment": "Remind them politely about the Pool Credit instalment, answer balance questions. Never pressure, "
                     "never threaten. Record the outcome.",
        "assist": "The shopkeeper asked for this call. Help with anything the tools allow.",
        "test": "This is a test call. Have a short friendly exchange, confirm you can hear them, then end the call.",
    }.get(call.purpose, "Help the shopkeeper.")
