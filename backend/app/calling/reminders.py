"""Reminder calls, run by the call worker (the hosted API sleeps on Render's free tier). Off unless
CALL_SCHEDULER=true. Every CALL_SCHEDULER_INTERVAL_SECONDS (60 s), inside calling hours only (India time):

  pool_closing  open pools whose deadline is within 2 h and not full -> invited shops that haven't joined
  delivery      funded pools whose delivery is due today -> member shops still waiting for their goods
  repayment     active Pool Credit loans: a reminder the day before the FIRST and the LAST daily instalment
                (repayment is an automatic daily cut of Paytm settlements, so a call every day would be spam)

Only shops with a phone number AND call consent. At most once per (kind, ref, merchant), enforced by the
unique constraint on call_reminders (insert first; a duplicate insert means someone already reminded them).
App open (seen in the last 2 min) -> the call rings the app (web call); otherwise a phone call is queued.
Each reminder also leaves an in-app nudge. Pool deadlines use the demo clock (like the rest of the app);
calling hours use the real clock (calls ring real people).
"""

from __future__ import annotations

import asyncio
import logging
import math
import uuid
from dataclasses import dataclass, field
from datetime import date, timedelta

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from ..core import clock, db
from ..core.config import settings
from ..models import Call, CallReminder, Loan, Merchant, MerchantContact, Pool, PoolCommitment, PoolInvite
from ..services import calls as svc
from ..services import nudges, web_calls
from ..services.common import fmt_inr

log = logging.getLogger("mohalla.calling.reminders")

CLOSING_WINDOW = timedelta(hours=2)
NUDGE_KIND = {"pool_closing": "pool_invite", "delivery": "delivery", "repayment": "credit"}


@dataclass
class Candidate:
    kind: str  # = call purpose
    ref: str
    merchant_id: uuid.UUID
    context: dict = field(default_factory=dict)
    pool_id: uuid.UUID | None = None


def instalment_paise(loan: Loan) -> int:
    total = loan.amount_paise * (1 + loan.rate_bps / 10_000 * loan.tenure_days / 365)
    return int(math.ceil(total / max(1, loan.tenure_days)))


def _ist_date(dt) -> date:
    return dt.astimezone(svc.IST).date()


async def _consenting(s, merchant_ids: set[uuid.UUID]) -> set[uuid.UUID]:
    if not merchant_ids:
        return set()
    q = select(MerchantContact.merchant_id).where(MerchantContact.merchant_id.in_(merchant_ids),
                                                  MerchantContact.call_consent_at.is_not(None))
    return set((await s.execute(q)).scalars().all())


async def candidates(s, now=None) -> list[Candidate]:
    """Everyone who should get a reminder right now (before dedupe)."""
    now = now or clock.now()
    today = _ist_date(now)
    out: list[Candidate] = []

    # pool closing within 2 h, not full -> invited, not joined
    pools = (await s.execute(select(Pool).where(Pool.status == "open", Pool.deadline > now,
                                                Pool.deadline <= now + CLOSING_WINDOW,
                                                Pool.committed_cases < Pool.target_cases))).scalars().all()
    for p in pools:
        joined = set((await s.execute(select(PoolCommitment.merchant_id)
                                      .where(PoolCommitment.pool_id == p.id))).scalars().all())
        invites = [i for i in (await s.execute(select(PoolInvite).where(
            PoolInvite.pool_id == p.id, PoolInvite.status == "invited"))).scalars().all() if i.merchant_id not in joined]
        ok = await _consenting(s, {i.merchant_id for i in invites})
        if not ok:
            continue
        ctx = await svc.pool_context(s, p)
        mins = max(1, int((p.deadline - now).total_seconds() // 60))
        ctx.update(cases_left=p.target_cases - p.committed_cases, closes_in_minutes=mins)
        for i in invites:
            if i.merchant_id in ok:
                out.append(Candidate("pool_closing", str(p.id), i.merchant_id,
                                     {**ctx, "suggested_cases": i.suggested_cases}, p.id))

    # delivery today -> members still waiting
    for p in (await s.execute(select(Pool).where(Pool.status == "funded"))).scalars().all():
        if p.delivery_deadline is None or _ist_date(p.delivery_deadline) != today:
            continue
        members = (await s.execute(select(PoolCommitment).where(PoolCommitment.pool_id == p.id,
                                                                PoolCommitment.status == "committed"))).scalars().all()
        ok = await _consenting(s, {c.merchant_id for c in members})
        if not ok:
            continue
        ctx = await svc.pool_context(s, p)
        for c in members:
            if c.merchant_id in ok:
                out.append(Candidate("delivery", str(p.id), c.merchant_id, {**ctx, "cases": c.cases}, p.id))

    # repayment: day before the first and the last daily instalment
    tomorrow = today + timedelta(days=1)
    loans = (await s.execute(select(Loan).where(Loan.status == "active"))).scalars().all()
    ok = await _consenting(s, {lo.merchant_id for lo in loans})
    for lo in loans:
        if lo.merchant_id not in ok:
            continue
        start = _ist_date(lo.created_at)
        if tomorrow not in (start + timedelta(days=1), start + timedelta(days=lo.tenure_days)):
            continue
        amt = instalment_paise(lo)
        out.append(Candidate("repayment", f"{lo.id}:{tomorrow.isoformat()}", lo.merchant_id,
                             {"loan_id": str(lo.id), "instalment_paise": amt, "instalment": fmt_inr(amt),
                              "due": tomorrow.isoformat(), "pool_id": str(lo.pool_id) if lo.pool_id else None},
                             lo.pool_id))
    return out


def nudge_text(c: Candidate) -> tuple[str, str]:
    x = c.context
    sku, sku_hi = x.get("sku", ""), x.get("sku_hi") or x.get("sku", "")
    if c.kind == "pool_closing":
        left = x.get("cases_left")
        return (f"{sku_hi} का पूल 2 घंटे के अंदर बंद होगा, {left} केस बाकी हैं। जुड़ना हो तो अभी जुड़ें।",
                f"The {sku} pool closes within 2 hours and {left} cases are left. Join now if you want in.")
    if c.kind == "delivery":
        return (f"आज आपकी {sku_hi} डिलीवरी आएगी। माल लेते समय QR स्कैन करें।",
                f"Your {sku} delivery arrives today. Scan the QR when you receive it.")
    return (f"कल आपकी Paytm सेटलमेंट से {x.get('instalment')} की पूल क्रेडिट किस्त कटेगी।",
            f"Tomorrow {x.get('instalment')} of Pool Credit will be deducted from your Paytm settlement.")


class Scheduler:
    def __init__(self, interval_s: float | None = None, max_per_tick: int | None = None):
        self.interval_s = interval_s or settings.call_scheduler_interval_seconds
        self.max_per_tick = max_per_tick or settings.call_scheduler_max_per_tick

    async def run(self) -> None:
        while True:
            try:
                done = await self.tick()
                for d in done:
                    log.info("reminder %s for %s -> %s call %s", d["kind"], d["merchant"], d["channel"], d["call_id"])
            except Exception as e:  # noqa: BLE001
                log.warning("reminder scheduler: %s: %s", type(e).__name__, str(e)[:200])
            await asyncio.sleep(self.interval_s)

    async def tick(self, real_now=None, demo_now=None) -> list[dict]:
        if not svc.within_hours(real_now):
            return []
        async with db.SessionLocal() as s:
            found = await candidates(s, demo_now)
            if not found:
                return []
            done_q = select(CallReminder.kind, CallReminder.ref, CallReminder.merchant_id).where(
                CallReminder.ref.in_({c.ref for c in found}))
            done = {(k, r, m) for k, r, m in (await s.execute(done_q)).all()}
            busy = set((await s.execute(select(Call.merchant_id).where(
                Call.merchant_id.in_({c.merchant_id for c in found}), Call.status.in_(svc.ACTIVE)))).scalars().all())
        out = []
        for c in found:
            if len(out) >= self.max_per_tick:
                break
            if (c.kind, c.ref, c.merchant_id) in done or c.merchant_id in busy:
                continue  # already reminded / on a call right now (try again next tick)
            r = await self.remind(c)
            if r:
                out.append(r)
                busy.add(c.merchant_id)
        return out

    async def remind(self, c: Candidate) -> dict | None:
        """Claim (kind, ref, merchant), then ring the app or queue a phone call, and leave a nudge. One transaction."""
        async with db.SessionLocal() as s:
            m = await s.get(Merchant, c.merchant_id)
            if m is None:
                return None
            row = CallReminder(kind=c.kind, ref=c.ref, merchant_id=m.id, created_at=svc.utcnow())
            s.add(row)
            try:
                await s.flush()
            except IntegrityError:
                await s.rollback()
                return None
            call = None
            if await web_calls.app_open(s, m.id):
                call = await web_calls.create_web_call(s, merchant=m, purpose=c.kind, requested_by="system",
                                                       context=c.context)
            else:
                try:
                    call = await svc.queue_call(s, purpose=c.kind, requested_by="system", merchant=m,
                                                context=c.context, enforce_hours=False)  # tick() checked
                except HTTPException as e:
                    log.info("reminder %s for %s: no call (%s)", c.kind, m.name, e.detail)
            row.channel = call.channel if call else "none"
            row.call_id = call.id if call else None
            hi, en = nudge_text(c)
            await nudges.create(s, m, NUDGE_KIND[c.kind], hi, en, pool_id=c.pool_id, llm_ok=False)
            try:
                await s.commit()
            except IntegrityError:
                await s.rollback()
                return None
            return {"kind": c.kind, "ref": c.ref, "merchant": m.name, "merchant_id": str(m.id),
                    "channel": row.channel, "call_id": str(call.id) if call else None}
