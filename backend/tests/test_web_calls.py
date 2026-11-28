"""In-app (web) calls and reminder calls: tokens, the /web agent session over a real WebSocket, claim-loop
exclusion, incoming/accept/decline/timeout, scheduler selection + dedupe + calling hours. No network."""

from __future__ import annotations

import asyncio
import json
import time
import uuid
from datetime import datetime, timedelta

import pytest
from sqlalchemy import delete, select, update

from app.calling import agent as agent_mod
from app.calling import audio, brain as brain_mod, clients
from app.calling import reminders
from app.calling.audio import FRAME_BYTES, Endpointer
from app.core import clock
from app.core.db import SessionLocal
from app.models import Call, CallReminder, Loan, MerchantContact, MerchantPresence, Nudge, Pool
from app.services import web_calls
from app.services.calls import IST, utcnow

from .conftest import M, O
from .test_calling import EnergyVad, demo_merchant, get, new_call, silence, tone
from .test_calls_api import _join_cola

NOON = datetime(2026, 11, 29, 12, 0, tzinfo=IST)


async def _set_consent(client, consent: bool = True):
    r = await client.put("/m/contact", headers=M, json={"phone": "+91 98765 43210", "consent": consent})
    assert r.status_code == 200, r.text


async def _clear_live_calls():
    async with SessionLocal() as s:
        await s.execute(update(Call).where(Call.status.in_(("queued", "dialing", "ringing", "in_call")))
                        .values(status="cancelled"))
        await s.execute(delete(CallReminder))
        await s.execute(delete(MerchantPresence))
        await s.commit()
    web_calls._presence_written.clear()


# ------------------------------------------------------------------ tokens
def test_token_roundtrip_tamper_and_expiry():
    cid = uuid.uuid4()
    tok = web_calls.make_token(cid)
    assert web_calls.check_token(cid, tok)
    assert web_calls.check_token(str(cid), tok)
    assert not web_calls.check_token(uuid.uuid4(), tok)  # another call
    exp, sig = tok.split(".")
    assert not web_calls.check_token(cid, f"{int(exp) + 3600}.{sig}")  # longer expiry, same signature
    assert not web_calls.check_token(cid, f"{exp}.{sig[:-1]}0" if sig[-1] != "0" else f"{exp}.{sig[:-1]}1")
    assert not web_calls.check_token(cid, web_calls.make_token(cid, ttl_s=-1))  # expired
    for junk in (None, "", "abc", "1.2.3", "x.y"):
        assert not web_calls.check_token(cid, junk)


# ------------------------------------------------------------------ API: start, incoming, accept, decline, timeout
async def test_merchant_starts_web_call(client):
    await _clear_live_calls()
    r = await client.post("/m/web-call", headers=M, json={})
    assert r.status_code == 200, r.text
    body = r.json()
    c = body["call"]
    assert c["channel"] == "web" and c["status"] == "dialing" and c["purpose"] == "assist"
    assert c["requested_by"] == "merchant" and c["to_masked"] == "web"
    assert body["ws_url"].endswith("/web") and web_calls.check_token(c["id"], body["token"])
    again = (await client.post("/m/web-call", headers=M, json={})).json()
    assert again["call"]["id"] == c["id"]  # double tap: same call
    # nothing rings for a call the merchant started
    assert (await client.get("/m/incoming-call", headers=M)).json()["call"] is None
    assert (await client.post("/m/web-call", headers=O)).status_code == 403


async def test_incoming_accept_decline_and_timeout(client):
    await _clear_live_calls()
    await _set_consent(client)
    m = await demo_merchant()
    r = await client.post("/calls", headers=O, json={"merchant_id": str(m.id), "purpose": "test", "channel": "web"})
    assert r.status_code == 200, r.text
    ring = r.json()
    assert ring["channel"] == "web" and ring["status"] == "ringing"
    inc = (await client.get("/m/incoming-call", headers=M)).json()
    assert inc["call"]["id"] == ring["id"] and inc["ring_seconds"] == 30
    async with SessionLocal() as s:  # polling marked the app as open
        assert await web_calls.app_open(s, m.id)

    acc = await client.post(f"/calls/{ring['id']}/web-accept", headers=M)
    assert acc.status_code == 200, acc.text
    assert acc.json()["call"]["status"] == "dialing" and web_calls.check_token(ring["id"], acc.json()["token"])
    assert (await client.get("/m/incoming-call", headers=M)).json()["call"] is None
    assert (await client.post(f"/calls/{ring['id']}/web-decline", headers=O)).status_code == 403
    await client.post(f"/calls/{ring['id']}/cancel", headers=M)  # not connected yet: cancelled at once
    assert (await get(uuid.UUID(ring["id"]))).status == "cancelled"

    # decline
    ring2 = (await client.post("/calls", headers=O, json={"merchant_id": str(m.id), "purpose": "delivery",
                                                          "channel": "web"})).json()
    d = (await client.post(f"/calls/{ring2['id']}/web-decline", headers=M)).json()
    assert d["status"] == "no_answer" and d["error"] == web_calls.DECLINED and d["ended_at"]
    assert (await client.post(f"/calls/{ring2['id']}/web-accept", headers=M)).status_code == 409

    # nobody answers for 30 s -> no_answer, phone call offered (the shop allows calls)
    ring3 = (await client.post("/calls", headers=O, json={"merchant_id": str(m.id), "purpose": "pool_closing",
                                                          "channel": "web"})).json()
    async with SessionLocal() as s:
        await s.execute(update(Call).where(Call.id == uuid.UUID(ring3["id"]))
                        .values(updated_at=utcnow() - timedelta(seconds=31)))
        await s.commit()
    assert (await client.get("/m/incoming-call", headers=M)).json()["call"] is None
    c3 = (await client.get(f"/calls/{ring3['id']}", headers=O)).json()
    assert c3["status"] == "no_answer" and c3["context"]["phone_fallback"] is True
    assert (await client.post(f"/calls/{ring3['id']}/web-accept", headers=M)).status_code == 409

    # no consent -> no phone fallback offered
    await _set_consent(client, False)
    ring4 = (await client.post("/calls", headers=O, json={"merchant_id": str(m.id), "purpose": "test",
                                                          "channel": "web"})).json()
    async with SessionLocal() as s:
        await s.execute(update(Call).where(Call.id == uuid.UUID(ring4["id"]))
                        .values(updated_at=utcnow() - timedelta(seconds=31)))
        await s.commit()
    await client.get("/m/incoming-call", headers=M)
    c4 = await get(uuid.UUID(ring4["id"]))
    assert c4.status == "no_answer" and "phone_fallback" not in c4.context
    # web calls need a merchant
    assert (await client.post("/calls", headers=O, json={"to_number": "+919000000009", "consent_confirmed": True,
                                                         "channel": "web"})).status_code == 422
    await _set_consent(client)


async def test_merchant_tapping_call_saathi_while_ringing_picks_it_up(client):
    await _clear_live_calls()
    m = await demo_merchant()
    ring = (await client.post("/calls", headers=O, json={"merchant_id": str(m.id), "purpose": "test",
                                                         "channel": "web"})).json()
    r = (await client.post("/m/web-call", headers=M, json={})).json()
    assert r["call"]["id"] == ring["id"] and r["call"]["status"] == "dialing"


async def test_claim_loop_never_dials_web_calls(client):
    from app.calling.worker import Worker

    cid = await new_call(purpose="test", status="queued")
    async with SessionLocal() as s:
        await s.execute(update(Call).where(Call.id == cid).values(channel="web", to_number="web"))
        await s.commit()
    w = Worker(gateway=None, prefetch=False)
    assert await w.next_queued() is None
    async with SessionLocal() as s:
        await s.execute(update(Call).where(Call.id == cid).values(channel="pstn"))
        await s.commit()
    assert (await w.next_queued()).id == cid
    await _clear_live_calls()


async def test_worker_web_tick_expires_unanswered(client):
    from app.calling.worker import Worker

    await _clear_live_calls()
    m = await demo_merchant()
    ring = (await client.post("/calls", headers=O, json={"merchant_id": str(m.id), "purpose": "test",
                                                         "channel": "web"})).json()
    w = Worker(gateway=None, prefetch=False)
    assert await w.web_tick() == 1 and await w.web_tick() == 0  # seen once
    async with SessionLocal() as s:
        await s.execute(update(Call).where(Call.id == uuid.UUID(ring["id"]))
                        .values(updated_at=utcnow() - timedelta(seconds=40)))
        await s.commit()
    await w.web_tick()
    assert (await get(uuid.UUID(ring["id"]))).status == "no_answer"


# ------------------------------------------------------------------ the /web agent session over a real socket
@pytest.fixture
def offline_agent(monkeypatch):
    async def synth(text, lang="hi"):
        return tone(600) if text.strip() else b""

    async def stt(pcm, lang="hi", speech_ms=1000, **kw):
        return "मैं इंतज़ार करूँगा"

    async def warm():
        return None

    monkeypatch.setattr(audio, "synth", synth)
    monkeypatch.setattr(audio, "prefetch", lambda *a, **k: None)
    monkeypatch.setattr(audio, "prefetch_text", lambda *a, **k: None)
    monkeypatch.setattr(audio, "transcribe", stt)
    monkeypatch.setattr(audio, "Endpointer", lambda: Endpointer(vad=EnergyVad()))
    monkeypatch.setattr(brain_mod, "default_providers", lambda: [])
    monkeypatch.setattr(clients, "warm", warm)
    monkeypatch.setattr(clients, "prepare", lambda: None)


async def _serve():
    server = await agent_mod.serve("127.0.0.1", 0)
    port = next(iter(server.sockets)).getsockname()[1]
    return server, port


async def test_web_session_end_to_end(client, offline_agent):
    from websockets.asyncio.client import connect

    cid = await new_call(purpose="issue", status="dialing", issue=True, attempts=1)
    async with SessionLocal() as s:
        await s.execute(update(Call).where(Call.id == cid).values(channel="web", to_number="web"))
        await s.commit()
    server, port = await _serve()
    try:
        got = {"audio": 0, "stop": False, "first_audio_s": None}
        t0 = time.monotonic()
        async with connect(f"ws://127.0.0.1:{port}/web", compression=None) as ws:
            await ws.send(json.dumps({"type": "start", "mohallaCallId": str(cid), "token": web_calls.make_token(cid)}))

            async def rx():
                async for msg in ws:
                    if isinstance(msg, bytes):
                        got["audio"] += len(msg)
                        got["first_audio_s"] = got["first_audio_s"] or time.monotonic() - t0
                    elif json.loads(msg).get("type") == "stop":
                        got["stop"] = True

            reader = asyncio.create_task(rx())
            await asyncio.sleep(0.3)
            assert got["audio"] > 0  # the opening plays at once
            assert (await get(cid)).status == "in_call"
            await asyncio.sleep(1.6)  # opening (2 sentences x 0.6 s) finished playing
            pcm = tone(600) + silence(900)
            for i in range(0, len(pcm), FRAME_BYTES):
                await ws.send(pcm[i:i + FRAME_BYTES])
                await asyncio.sleep(0.005)
            await asyncio.wait_for(reader, 10)  # goodbye, stop, socket closed by the agent
        assert got["stop"]
        await asyncio.sleep(0.3)
        c = await get(cid)
        assert c.status == "completed" and c.ended_at and c.answered_at and c.error is None
        assert c.outcome["choice"] == "wait"
    finally:
        server.close()
        await server.wait_closed()


async def test_web_session_refuses_bad_tokens_and_phone_path(client, offline_agent):
    from websockets.asyncio.client import connect

    cid = await new_call(purpose="test", status="dialing", attempts=1)
    async with SessionLocal() as s:
        await s.execute(update(Call).where(Call.id == cid).values(channel="web", to_number="web"))
        await s.commit()
    server, port = await _serve()
    try:
        for token in ("nope", web_calls.make_token(uuid.uuid4()), web_calls.make_token(cid, ttl_s=-5)):
            async with connect(f"ws://127.0.0.1:{port}/web") as ws:
                await ws.send(json.dumps({"type": "start", "mohallaCallId": str(cid), "token": token}))
                msgs = [m async for m in ws]
            assert json.loads(msgs[0]) == {"type": "error", "reason": "bad or expired token"}
            assert not any(isinstance(m, bytes) for m in msgs)
        # the phone path never takes an in-app call
        async with connect(f"ws://127.0.0.1:{port}/agent") as ws:
            await ws.send(json.dumps({"type": "start", "mohallaCallId": str(cid)}))
            msgs = [m async for m in ws]
        assert not any(isinstance(m, bytes) for m in msgs)
        assert (await get(cid)).status == "dialing"  # untouched
        # and /web never takes a phone call
        pid = await new_call(purpose="test", status="ringing", attempts=1)
        async with connect(f"ws://127.0.0.1:{port}/web") as ws:
            await ws.send(json.dumps({"type": "start", "mohallaCallId": str(pid), "token": web_calls.make_token(pid)}))
            msgs = [m async for m in ws]
        assert json.loads(msgs[0])["type"] == "error" and (await get(pid)).status == "ringing"
    finally:
        server.close()
        await server.wait_closed()
        await _clear_live_calls()


# ------------------------------------------------------------------ reminder scheduler
async def test_scheduler_pool_closing_dedupe_hours_and_app_open(client):
    await _clear_live_calls()
    await _set_consent(client)
    m = await demo_merchant()
    sched = reminders.Scheduler(max_per_tick=50)
    # outside calling hours: nothing at all
    assert await sched.tick(real_now=datetime(2026, 11, 29, 21, 30, tzinfo=IST)) == []
    assert await sched.tick(real_now=datetime(2026, 11, 29, 8, 59, tzinfo=IST)) == []

    async with SessionLocal() as s:
        found = [c for c in await reminders.candidates(s) if c.merchant_id == m.id]
    closing = [c for c in found if c.kind == "pool_closing"]
    assert closing and closing[0].context["sku"] and closing[0].context["cases_left"] > 0

    done = [d for d in await sched.tick(real_now=NOON) if d["merchant_id"] == str(m.id)]
    assert len(done) == 1 and done[0]["kind"] == "pool_closing" and done[0]["channel"] == "pstn"
    call = await get(uuid.UUID(done[0]["call_id"]))
    assert call.status == "queued" and call.purpose == "pool_closing" and call.requested_by == "system"
    async with SessionLocal() as s:
        nudge = (await s.execute(select(Nudge).where(Nudge.merchant_id == m.id).order_by(Nudge.created_at.desc()))
                 ).scalars().first()
        assert nudge.kind == "pool_invite" and "2 घंटे" in nudge.text_hi
    # same pool again: never twice, even after the call ended
    async with SessionLocal() as s:
        await s.execute(update(Call).where(Call.id == call.id).values(status="completed"))
        await s.commit()
    assert not [d for d in await sched.tick(real_now=NOON) if d["merchant_id"] == str(m.id)]

    # app open -> the reminder rings the app instead of the phone
    async with SessionLocal() as s:
        await s.execute(delete(CallReminder))
        s.add(MerchantPresence(merchant_id=m.id, seen_at=utcnow()))
        await s.commit()
    done = [d for d in await sched.tick(real_now=NOON) if d["merchant_id"] == str(m.id)]
    assert done and done[0]["channel"] == "web"
    web = await get(uuid.UUID(done[0]["call_id"]))
    assert web.channel == "web" and web.status == "ringing" and web.purpose == "pool_closing"
    inc = (await client.get("/m/incoming-call", headers=M)).json()
    assert inc["call"]["id"] == str(web.id)

    # busy (on a call): skipped without using up the reminder
    async with SessionLocal() as s:
        await s.execute(delete(CallReminder))
        await s.commit()
    assert not [d for d in await sched.tick(real_now=NOON) if d["merchant_id"] == str(m.id)]
    async with SessionLocal() as s:
        assert (await s.execute(select(CallReminder).where(CallReminder.merchant_id == m.id))).first() is None
    await _clear_live_calls()


async def test_scheduler_skips_shops_without_consent(client):
    await _clear_live_calls()
    await _set_consent(client, False)
    m = await demo_merchant()
    async with SessionLocal() as s:
        assert not [c for c in await reminders.candidates(s) if c.merchant_id == m.id]
    await _set_consent(client)


async def test_scheduler_delivery_and_repayment_selection(client):
    await _clear_live_calls()
    await _set_consent(client)
    m = await demo_merchant()
    cola = await _join_cola(client)  # funded, Ramesh is a member, with Pool Credit
    now = clock.now()
    async with SessionLocal() as s:
        await s.execute(update(Pool).where(Pool.id == uuid.UUID(cola["id"])).values(delivery_deadline=now + timedelta(hours=3)))
        await s.commit()
        loan = (await s.execute(select(Loan).where(Loan.merchant_id == m.id, Loan.status == "active"))).scalars().first()
        assert loan is not None
        found = [c for c in await reminders.candidates(s, now) if c.merchant_id == m.id]
    kinds = {c.kind: c for c in found}
    assert kinds["delivery"].ref == cola["id"] and kinds["delivery"].context["cases"] == 6
    rep = kinds["repayment"]  # loan taken today -> first instalment tomorrow
    tomorrow = (now.astimezone(IST).date() + timedelta(days=1)).isoformat()
    assert rep.ref == f"{loan.id}:{tomorrow}" and rep.context["instalment_paise"] == reminders.instalment_paise(loan)
    assert rep.context["instalment_paise"] > loan.amount_paise // loan.tenure_days
    # mid-tenure: no repayment reminder; the day before the last instalment: yes
    async with SessionLocal() as s:
        mid = [c for c in await reminders.candidates(s, now + timedelta(days=10)) if c.merchant_id == m.id]
        last = [c for c in await reminders.candidates(s, now + timedelta(days=loan.tenure_days - 1))
                if c.merchant_id == m.id]
    assert "repayment" not in {c.kind for c in mid}
    assert "repayment" in {c.kind for c in last}
    async with SessionLocal() as s:  # contacts survive demo resets: leave the shop as other tests expect
        await s.execute(delete(MerchantContact).where(MerchantContact.merchant_id == m.id))
        await s.commit()
    await _clear_live_calls()
