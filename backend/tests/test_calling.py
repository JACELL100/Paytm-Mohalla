"""Call worker + phone agent (app.calling). No network: fake gateway, fake STT/TTS, rule-based brain."""

from __future__ import annotations

import array
import asyncio
import json
import math
import uuid
from datetime import timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import select, update

from app.calling import agent as agent_mod
from app.calling import audio, brain as brain_mod, worker as worker_mod
from app.calling.audio import FRAME_BYTES, Endpointer, clean_transcript, split_sentences
from app.calling.brain import Brain, classify
from app.calling.gateway import DeviceOffline
from app.calling.worker import Worker
from app.core.config import settings
from app.core.db import SessionLocal
from app.models import Call, CallTurn, Issue, Merchant, MerchantContact, PendingAction, Pool, Sku
from app.services import actions
from app.services.calls import utcnow


# ------------------------------------------------------------------ helpers
def tone(ms: int, amp: int = 3000) -> bytes:
    n = 16 * ms
    return array.array("h", (int(amp * math.sin(i / 3)) for i in range(n))).tobytes()


def silence(ms: int) -> bytes:
    return b"\x00" * (32 * ms)


class EnergyVad:
    """Deterministic stand-in for webrtcvad: loud frame = speech."""

    def is_speech(self, frame: bytes, rate: int) -> bool:
        return audio.rms(frame) > 500


def endpointer(**kw) -> Endpointer:
    return Endpointer(vad=EnergyVad(), **kw)


async def demo_merchant() -> Merchant:
    async with SessionLocal() as s:
        return (await s.execute(select(Merchant).order_by(Merchant.is_demo.desc(), Merchant.shop_no))).scalars().first()


async def new_call(purpose: str = "issue", status: str = "queued", issue: bool = False, **kw) -> uuid.UUID:
    m = await demo_merchant()
    now = utcnow()
    async with SessionLocal() as s:
        # only the call under test may be queued
        await s.execute(update(Call).where(Call.status.in_(("queued", "dialing", "ringing", "in_call")))
                        .values(status="cancelled"))
        if await s.get(MerchantContact, m.id) is None:
            s.add(MerchantContact(merchant_id=m.id, phone="+919000000001", call_consent_at=now, call_lang="hi",
                                  updated_at=now))
        iid = None
        ctx = {"sku": "Cola 2L", "sku_hi": "कोला", "distributor": "Shree Ganesh", "issue_kind": "delayed",
               "eta": "कल शाम 6 बजे", "cases": 6}
        if issue:
            i = Issue(kind="delayed", note="truck", eta="kal", context=ctx, responses={}, created_at=now)
            s.add(i)
            await s.flush()
            iid = i.id
        c = Call(merchant_id=m.id, to_number="+919000000001", purpose=purpose, lang="hi", context=ctx, issue_id=iid,
                 status=status, attempts=kw.pop("attempts", 0), created_at=now, updated_at=now, **kw)
        s.add(c)
        await s.commit()
        return c.id


async def get(call_id: uuid.UUID) -> Call:
    async with SessionLocal() as s:
        return await s.get(Call, call_id)


# ------------------------------------------------------------------ VAD endpointing
def test_endpointer_utterance_after_silence():
    ep = endpointer()
    evs = ep.feed(silence(500) + tone(600))
    assert [e.kind for e in evs] == ["speech_start"]
    assert ep.in_speech
    evs = ep.feed(silence(650))  # < 700 ms: still the same utterance
    assert evs == []
    evs = ep.feed(tone(300) + silence(720))
    assert [e.kind for e in evs] == ["utterance"]
    u = evs[0]
    assert 850 <= u.speech_ms <= 960
    # pre-roll included, most of the trailing silence dropped
    assert len(u.pcm) < len(silence(300) + tone(600) + silence(650) + tone(300) + silence(720))
    assert not ep.in_speech


def test_endpointer_ignores_short_blips_and_caps_long_speech():
    ep = endpointer()
    assert ep.feed(tone(160) + silence(1000)) == []  # 160 ms < 240 ms needed to start
    ep = endpointer(max_ms=2000)
    evs = ep.feed(tone(2500))
    # capped at 2 s without waiting for silence; the speech that goes on starts a new segment
    assert [e.kind for e in evs] == ["speech_start", "utterance", "speech_start"]
    assert evs[1].speech_ms >= 1700
    # partial frames are buffered until complete
    ep = endpointer()
    data = tone(400) + silence(800)
    out = []
    for i in range(0, len(data), 333):
        out += ep.feed(data[i:i + 333])
    assert [e.kind for e in out] == ["speech_start", "utterance"]


def test_real_webrtcvad_quiet_line_is_not_speech():
    ep = Endpointer()
    assert not ep.is_speech(silence(20))
    noise = array.array("h", (((i * 7919) % 61) - 30 for i in range(320))).tobytes()  # faint hiss
    assert len(noise) == FRAME_BYTES and not ep.is_speech(noise)


# ------------------------------------------------------------------ text helpers
def test_split_sentences():
    assert split_sentences("") == []
    s = split_sentences("ठीक है। आपका ऑर्डर बना रहेगा! क्या और कुछ?")
    assert s == ["ठीक है।", "आपका ऑर्डर बना रहेगा!", "क्या और कुछ?"]
    # never split inside an amount; a long first sentence is split at ", " for a faster first chunk
    s = split_sentences("बहुत बढ़िया, दो केस के लिए ₹1,633 का भुगतान होगा और आप ₹95 बचाएंगे। कृपया हाँ कहें।")
    assert s[0] == "बहुत बढ़िया," and "₹1,633" in s[1] and s[-1] == "कृपया हाँ कहें।"
    assert split_sentences("Okay. Thanks, bye!") == ["Okay.", "Thanks, bye!"]


def test_clean_transcript_drops_whisper_hallucinations():
    assert clean_transcript("Thank you.") == ""
    assert clean_transcript("Subtitles by the Amara.org community") == ""
    assert clean_transcript("धन्यवाद।", speech_ms=300) == ""  # short noise burst
    assert clean_transcript("धन्यवाद।", speech_ms=900) == "धन्यवाद।"  # a real thank-you at the end
    assert clean_transcript("  .  ") == ""
    assert clean_transcript("हाँ") == "हाँ"  # Devanagari vowel signs count as letters
    assert clean_transcript("मैं इंतज़ार करूँगा", no_speech_prob=0.95) == ""
    assert clean_transcript("मैं इंतज़ार करूँगा") == "मैं इंतज़ार करूँगा"


# ------------------------------------------------------------------ rule fallback
@pytest.mark.parametrize("text,want", [
    ("मैं इंतज़ार करूँगा", "wait"), ("हाँ रुक जाएँगे, कोई बात नहीं", "wait"), ("main intezaar karunga", "wait"),
    ("मुझे पैसे वापस चाहिए", "refund"), ("रिफंड कर दो", "refund"), ("इंतज़ार नहीं करूँगा", "refund"),
    ("paisa wapas karo", "refund"), ("किसी से बात करनी है", "callback"), ("मैनेजर से बात करवाइए", "callback"),
    ("हाँ ठीक है", "yes"), ("नहीं", "no"), ("बाय", "bye"), ("आज मौसम अच्छा है", None),
])
def test_classify(text, want):
    assert classify(text) == want


async def test_rules_finish_an_issue_call(client):
    cid = await new_call(issue=True)
    call, m = await get(cid), await demo_merchant()
    got = []

    async def on_outcome(choice, note):
        got.append(choice)

    b = Brain(call, m, providers=[], on_outcome=on_outcome)
    assert "रमेश" in b.opening or "Ramesh" in b.opening
    r = await b.respond("हाँ जी मैं इंतज़ार करूँगा")
    assert r.end and r.provider == "rules" and b.choice == "wait" and got == ["wait"]
    assert r.text == brain_mod.goodbye("wait", "hi")

    b = Brain(call, m, providers=[])
    r1 = await b.respond("आज मौसम अच्छा है")
    assert not r1.end and "इंतज़ार" in r1.text  # asks again once
    r2 = await b.respond("हम्म")
    assert r2.end and b.choice == "callback"  # still unclear: a person will call back

    b = Brain(call, m, providers=[])
    assert (await b.respond("पैसे वापस कर दो")).end and b.choice == "refund"


class _FakeCompletions:
    def __init__(self, script):
        self.script = list(script)
        self.calls = 0

    async def create(self, **kw):
        self.calls += 1
        item = self.script.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def _msg(content="", tools=()):
    tcs = [SimpleNamespace(id=f"t{i}", function=SimpleNamespace(name=n, arguments=json.dumps(a)))
           for i, (n, a) in enumerate(tools)]
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content, tool_calls=tcs or None))])


class _FakeProvider(brain_mod.Provider):
    def __init__(self, name, script):
        super().__init__(name, "http://x", "k", "m")
        self.comp = _FakeCompletions(script)

    def client(self):
        return SimpleNamespace(chat=SimpleNamespace(completions=self.comp))


async def test_llm_chain_falls_back_and_record_outcome_ends_issue_call(client):
    cid = await new_call(issue=True)
    call, m = await get(cid), await demo_merchant()
    broken = _FakeProvider("groq", [RuntimeError("429 rate limited")])
    good = _FakeProvider("openrouter:x", [_msg(tools=[("record_outcome", {"choice": "refund", "note": "needs cash"})])])
    b = Brain(call, m, providers=[broken, good])
    r = await b.respond("पैसे वापस चाहिए")
    assert r.provider == "openrouter:x" and r.end and b.choice == "refund" and b.note == "needs cash"
    assert r.text == brain_mod.goodbye("refund", "hi")  # canned (pre-synthesized) goodbye, one LLM round
    assert good.comp.calls == 1
    # plain text reply, no tools
    b = Brain(call, m, providers=[_FakeProvider("groq", [_msg("जी, बताइए?")])])
    r = await b.respond("हेलो")
    assert r.text == "जी, बताइए?" and not r.end
    b.commit("हेलो", r)
    assert b.history[-2:] == [{"role": "user", "content": "हेलो"}, {"role": "assistant", "content": "जी, बताइए?"}]


async def _cola_pool() -> Pool:
    async with SessionLocal() as s:
        return (await s.execute(select(Pool).join(Sku, Sku.id == Pool.sku_id)
                                .where(Sku.name == "Cola 2L", Pool.status == "open"))).scalars().first()


async def test_confirm_on_call_respects_the_limit(client, monkeypatch):
    m0, pool = await demo_merchant(), await _cola_pool()
    cid = await new_call(purpose="pool_closing", status="in_call")
    call = await get(cid)
    b = Brain(call, m0, providers=[])
    async with SessionLocal() as s:
        m = await s.get(Merchant, m0.id)
        a, _ = await actions.propose_commit(s, m, pool.id, 2, False, clamp=True)
        await s.commit()
        amount = a.payload["amount_paise"]
        monkeypatch.setattr(settings, "call_confirm_limit_paise", amount - 1)
        res = await b.confirm_on_call(s, m, str(a.id), a)
        assert res["confirmed"] is False and "Confirm in the Mohalla app" in res["note"]
        assert (await s.get(PendingAction, a.id)).status == "pending"  # nothing moved
        monkeypatch.setattr(settings, "call_confirm_limit_paise", amount)
        res = await b.confirm_on_call(s, m, str(a.id), a)
        assert res["confirmed"] is True
    async with SessionLocal() as s:
        assert (await s.get(PendingAction, a.id)).status == "confirmed"
    assert b.choice == "joined" and any(x.startswith("Confirmed on the call") for x in b.action_log)


async def test_rules_confirm_the_card_prepared_on_this_call(client, monkeypatch):
    monkeypatch.setattr(settings, "call_confirm_limit_paise", 10)  # everything is over the phone limit
    m0, pool = await demo_merchant(), await _cola_pool()
    call = await get(await new_call(purpose="pool_closing", status="in_call"))
    b = Brain(call, m0, providers=[])
    async with SessionLocal() as s:
        a, _ = await actions.propose_commit(s, await s.get(Merchant, m0.id), pool.id, 2, False, clamp=True)
        await s.commit()
    b.cards = {str(a.id): a.summary_en}
    r = await b.respond("हाँ कन्फर्म कर दो")
    assert "ऐप" in r.text and not r.end  # over the limit: tap Confirm in the app
    async with SessionLocal() as s:
        assert (await s.get(PendingAction, a.id)).status == "pending"


# ------------------------------------------------------------------ worker state machine
class FakeGateway:
    def __init__(self, states=(), devices=None, on_state=None):
        self.states = list(states)
        self.devs = devices if devices is not None else [
            {"id": "sim", "name": "Mock", "connected": True, "health": {"battery": 80}}]
        self.on_state = on_state
        self.created, self.hangups = [], []
        self.answered = None

    async def devices(self):
        return self.devs

    async def create_call(self, device_id, to, mohalla_call_id, metadata=None):
        if not any(d.get("connected") for d in self.devs):
            raise DeviceOffline("device is offline", 409, "DEVICE_OFFLINE")
        self.created.append((device_id, to, mohalla_call_id))
        return {"id": f"g{len(self.created)}", "state": "queued"}

    async def get_call(self, gid):
        st = self.states.pop(0) if len(self.states) > 1 else self.states[0]
        if st == "active" and not self.answered:
            self.answered = "2026-11-29T10:00:00Z"
        if self.on_state:
            await self.on_state(st)
        return {"id": gid, "state": st, "answeredAt": self.answered}

    async def hangup(self, gid):
        self.hangups.append(gid)
        self.states = ["ended"]


def fast_worker(gw, **kw) -> Worker:
    return Worker(gw, poll_s=0, monitor_s=0.01, prefetch=False, audio_timeout_s=kw.pop("audio_timeout_s", 0.3),
                  dial_timeout_s=kw.pop("dial_timeout_s", 2.0), hangup_grace_s=0.5, **kw)


async def test_worker_answered_call_completes(client):
    cid = await new_call()
    seen = []

    async def agent_answers(state):
        seen.append((await get(cid)).status)
        if state == "active":  # what the agent does when the gateway connects the audio
            await worker_mod.store.update_call(cid, only_if_status=("dialing", "ringing"), status="in_call",
                                               answered_at=utcnow())

    gw = FakeGateway(["queued", "dialing", "dialing", "active", "active", "ended"], on_state=agent_answers)
    assert await fast_worker(gw).tick() == cid
    c = await get(cid)
    assert c.status == "completed" and c.attempts == 1 and c.ended_at and c.answered_at and c.error is None
    assert c.gateway_call_id == "g1" and gw.created[0] == ("sim", "+919000000001", str(cid))
    assert "ringing" in seen and "in_call" in seen


async def test_worker_no_answer_requeues_then_gives_up(client):
    cid = await new_call()
    gw = FakeGateway(["dialing", "dialing", "ended"])
    w = fast_worker(gw)
    assert await w.tick() == cid
    c = await get(cid)
    assert c.status == "queued" and c.attempts == 1 and "No answer" in c.error
    assert c.not_before - utcnow() > timedelta(minutes=settings.call_retry_minutes) - timedelta(seconds=10)
    assert await w.tick() is None  # not before the retry time
    await worker_mod.store.update_call(cid, not_before=utcnow() - timedelta(seconds=1))
    gw.states = ["dialing", "failed"]
    assert await w.tick() == cid
    c = await get(cid)
    assert c.status == "failed" and c.attempts == 2 and c.ended_at  # gateway "failed" on the last attempt
    cid = await new_call(attempts=1)
    gw.states = ["dialing", "ended"]
    await w.tick()
    assert (await get(cid)).status == "no_answer"


async def test_worker_dial_timeout_hangs_up(client):
    cid = await new_call(attempts=1)
    gw = FakeGateway(["dialing"])
    await fast_worker(gw, dial_timeout_s=0.1).tick()
    assert gw.hangups == ["g1"] and (await get(cid)).status == "no_answer"


async def test_worker_offline_phone_leaves_call_queued(client):
    cid = await new_call()
    gw = FakeGateway(devices=[{"id": "sim", "connected": False}])
    w = fast_worker(gw)
    assert await w.tick() is None
    c = await get(cid)
    assert c.status == "queued" and c.attempts == 0 and c.error == "Phone line offline" and not gw.created
    hb = await w.health()
    assert hb["phone_connected"] is False and hb["gateway_online"] is True
    # call audio helper not running on the phone: don't ring a real person into silence
    gw.devs = [{"id": "sim", "name": "Phone", "connected": True, "health": {"audio": "stopped", "battery": 50}}]
    assert await w.tick() is None
    c = await get(cid)
    assert c.status == "queued" and c.attempts == 0 and "audio" in c.error
    hb = await w.health()
    assert hb["phone_connected"] and not hb["audio_ready"] and hb["device"] == {"id": "sim", "name": "Phone"}


async def test_worker_answered_without_audio_fails(client):
    cid = await new_call()
    gw = FakeGateway(["dialing", "active"])
    await fast_worker(gw).tick()
    c = await get(cid)
    assert gw.hangups == ["g1"] and c.status == "failed" and "audio" in c.error


async def test_worker_cancel_hangs_up(client):
    cid = await new_call()

    async def cancel_when_ringing(state):
        if state == "dialing":
            c = await get(cid)
            await worker_mod.store.update_call(cid, context={**c.context, "hangup_requested": True})

    gw = FakeGateway(["dialing", "dialing", "dialing"], on_state=cancel_when_ringing)
    await fast_worker(gw).tick()
    assert gw.hangups == ["g1"] and (await get(cid)).status == "cancelled"


async def test_worker_recovers_orphaned_calls(client):
    cid = await new_call(status="in_call", gateway_call_id="gold", attempts=1)
    gw = FakeGateway(["active"])
    w = fast_worker(gw)
    await w.recover()
    c = await get(cid)
    assert c.status == "failed" and c.error == "Call worker restarted" and c.ended_at and gw.hangups == ["gold"]
    # guard: a call stuck active far longer than a call can last
    cid = await new_call(status="ringing", attempts=1)
    await w.expire_stuck()
    assert (await get(cid)).status == "ringing"  # fresh: left alone
    await worker_mod.store.update_call(cid, updated_at=utcnow() - timedelta(seconds=settings.call_max_seconds + 61))
    await w.expire_stuck()
    assert (await get(cid)).status == "failed"


async def test_worker_heartbeat_written(client):
    from app.models import WorkerStatus

    w = fast_worker(FakeGateway())
    await worker_mod.store.heartbeat(await w.health())
    async with SessionLocal() as s:
        ws = await s.get(WorkerStatus, 1)
    assert ws.data["phone_connected"] is True and ws.data["device"]["id"] == "sim"
    try:
        r = await client.get("/calls/gateway", headers={"Authorization": "Bearer dev-ops"})
        assert r.json()["online"] is True and r.json()["phone_connected"] is True
    finally:  # other tests expect "no worker has ever connected"
        async with SessionLocal() as s:
            await s.delete(await s.get(WorkerStatus, 1))
            await s.commit()


# ------------------------------------------------------------------ agent session (fake socket)
class FakeSocket:
    def __init__(self):
        self.inbox: asyncio.Queue = asyncio.Queue()
        self.sent: list = []
        self.closed = asyncio.Event()

    async def recv(self):
        item = await self.inbox.get()
        if item is None:
            raise ConnectionError("closed")
        return item

    def __aiter__(self):
        return self

    async def __anext__(self):
        if self.closed.is_set():
            raise StopAsyncIteration
        get = asyncio.ensure_future(self.inbox.get())
        closed = asyncio.ensure_future(self.closed.wait())
        done, _ = await asyncio.wait({get, closed}, return_when=asyncio.FIRST_COMPLETED)
        if get not in done:
            get.cancel()
            raise StopAsyncIteration
        closed.cancel()
        item = get.result()
        if item is None:
            raise StopAsyncIteration
        return item

    async def send(self, data):
        self.sent.append(data)

    async def close(self, *a):
        self.closed.set()


@pytest.fixture
def fake_tts(monkeypatch):
    async def synth(text, lang="hi"):
        return tone(800) if text.strip() else b""  # 0.8 s per sentence

    monkeypatch.setattr(audio, "synth", synth)
    monkeypatch.setattr(audio, "prefetch", lambda *a, **k: None)
    monkeypatch.setattr(audio, "prefetch_text", lambda *a, **k: None)


async def _feed(ws, pcm: bytes, realtime: float = 0.25):
    """Send 20 ms frames, at `realtime` x real speed (4x faster by default)."""
    for i in range(0, len(pcm), FRAME_BYTES):
        await ws.inbox.put(pcm[i:i + FRAME_BYTES])
        await asyncio.sleep(0.02 * realtime)


async def test_agent_session_issue_call_end_to_end(client, fake_tts):
    cid = await new_call(status="ringing", issue=True, attempts=1)
    m = await demo_merchant()

    async def stt(pcm, lang, speech_ms):
        return "मैं इंतज़ार करूँगा"

    ws = FakeSocket()
    sess = agent_mod.CallSession(ws, stt=stt, brain_factory=lambda c, mm, **kw: Brain(c, mm, providers=[], **kw))
    sess.vad = endpointer()
    run = asyncio.create_task(sess.run())
    await ws.inbox.put(json.dumps({"type": "start", "callId": "gw1", "mohallaCallId": str(cid)}))
    await asyncio.sleep(0.3)
    assert any(isinstance(x, bytes) for x in ws.sent)  # opening line spoken at once
    await asyncio.sleep(max(0.0, sess.speaking_until - sess.now()) + 0.1)
    await _feed(ws, tone(600) + silence(900))
    await asyncio.wait_for(ws.closed.wait(), 10)  # goodbye played, then the socket closed (= hang up)
    assert sess.now() >= sess.speaking_until  # never cut the goodbye off
    await asyncio.wait_for(run, 10)

    c = await get(cid)
    assert c.status == "in_call" and c.answered_at  # the worker finalises the status
    assert c.outcome["choice"] == "wait" and "will wait" in c.outcome["summary"]
    assert "Recorded choice: wait" in c.outcome["actions"]
    async with SessionLocal() as s:
        turns = (await s.execute(select(CallTurn).where(CallTurn.call_id == cid).order_by(CallTurn.id))).scalars().all()
        issue = await s.get(Issue, c.issue_id)
    assert [t.role for t in turns] == ["agent", "caller", "agent"]
    assert "AI" in turns[0].text and turns[1].text == "मैं इंतज़ार करूँगा"
    assert issue.responses[str(m.id)]["choice"] == "wait"


async def test_agent_barge_in_clears_audio(client, fake_tts):
    cid = await new_call(status="ringing", attempts=1)
    replies = []

    async def stt(pcm, lang, speech_ms):
        return "पैसे वापस कर दो"

    def factory(c, mm, **kw):
        b = Brain(c, mm, providers=[], **kw)
        orig = b.respond

        async def respond(text):
            replies.append(text)
            return await orig(text)
        b.respond = respond
        return b

    ws = FakeSocket()
    sess = agent_mod.CallSession(ws, stt=stt, brain_factory=factory)
    sess.vad = endpointer()
    run = asyncio.create_task(sess.run())
    await ws.inbox.put(json.dumps({"type": "start", "mohallaCallId": str(cid)}))
    await asyncio.sleep(0.2)
    assert sess.speaking() and sess.protect_until > sess.now()
    # 240 ms "hello" during the protected first sentence: speech starts, no barge-in, too short to answer
    await _feed(ws, tone(240) + silence(760), realtime=1.0)
    assert '{"type": "clear"}' not in ws.sent and not sess.vad.in_speech
    await asyncio.sleep(max(0.0, sess.protect_until - sess.now()) + 0.05)
    assert sess.speaking()
    await _feed(ws, tone(400), realtime=1.0)  # talks over the rest of the opening
    assert '{"type": "clear"}' in ws.sent and not sess.speaking()
    await _feed(ws, silence(800))
    await asyncio.wait_for(ws.closed.wait(), 10)
    await asyncio.wait_for(run, 10)
    assert replies and (await get(cid)).outcome["choice"] == "refund"


async def test_agent_hangs_up_on_unknown_or_finished_call(client, fake_tts):
    ws = FakeSocket()
    sess = agent_mod.CallSession(ws, stt=None)
    run = asyncio.create_task(sess.run())
    await ws.inbox.put(json.dumps({"type": "start", "mohallaCallId": str(uuid.uuid4())}))
    await asyncio.wait_for(run, 5)
    assert ws.closed.is_set()
    cid = await new_call(status="cancelled")
    ws = FakeSocket()
    await ws.inbox.put(json.dumps({"type": "start", "mohallaCallId": str(cid)}))
    await asyncio.wait_for(agent_mod.CallSession(ws).run(), 5)
    assert ws.closed.is_set() and not any(isinstance(x, bytes) for x in ws.sent)


def test_low_confidence_noise_is_dropped_but_clear_short_answers_kept():
    from app.calling.audio import clean_transcript

    # real call: line noise transcribed as gibberish with low decoder confidence
    assert clean_transcript("अजया, झार्ण, भूट्पाइब।", speech_ms=900, no_speech_prob=0.2, avg_logprob=-1.2) == ""
    assert clean_transcript("प्रॉप्ट", speech_ms=500, no_speech_prob=0.3, avg_logprob=-0.8) == ""
    # clear, confident short answers survive
    assert clean_transcript("हाँ", speech_ms=400, no_speech_prob=0.05, avg_logprob=-0.2) == "हाँ"
    assert clean_transcript("मेरा ऑर्डर कहां पहुँचा है?", speech_ms=1800, no_speech_prob=0.02,
                            avg_logprob=-0.45) == "मेरा ऑर्डर कहां पहुँचा है?"
