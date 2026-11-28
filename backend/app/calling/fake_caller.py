"""Fake caller: plays the OpenLine gateway's role so the agent can be tested without a phone.

    # queue a test issue call in the (SQLite) DB, serve the agent in-process, and talk to it
    python -m app.calling.fake_caller --create --serve --say "मैं इंतज़ार करूँगा।"
    # talk to an agent that's already running (python -m app.calling) about an existing call
    python -m app.calling.fake_caller --call-id <calls.id> --say "पैसे वापस कर दो।"
    # play the merchant's browser instead (an in-app call over /web, with a signed token)
    python -m app.calling.fake_caller --create --web --purpose assist --serve --port 9111

Streams real-time 20 ms frames (silence between utterances, like a phone line), waits for the agent to
finish speaking before each utterance, saves a stereo WAV (left = caller, right = agent) and prints the
transcript, the outcome and the latency from the end of each utterance to the agent's first audio byte.
--create refuses to write to a non-SQLite database unless --allow-remote is given.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import sys
import time
import uuid
from pathlib import Path

from ..core.config import settings
from ..core.loops import use_selector_policy
from . import audio

DEFAULT_SAY = {
    "issue": ["मैं इंतज़ार करूँगा।"],
    "pool_closing": ["हाँ, मुझे दो केस चाहिए।", "हाँ, कन्फर्म कर दो।"],
    "delivery": ["हाँ, दुकान शाम तक खुली रहेगी।"],
    "repayment": ["ठीक है, समझ गया।"],
    "assist": ["मेरा ट्रस्ट स्कोर कितना है?", "बस, धन्यवाद।"],
    "test": ["हाँ, आवाज़ आ रही है।"],
}


async def create_call(purpose: str, merchant_id: str | None, lang: str, web: bool = False) -> uuid.UUID:
    from sqlalchemy import select

    from ..core.db import SessionLocal
    from ..models import Call, Issue, Merchant, MerchantContact, Pool, Sku
    from ..services import calls as svc

    async with SessionLocal() as s:
        if merchant_id:
            m = await s.get(Merchant, uuid.UUID(merchant_id))
        else:
            m = (await s.execute(select(Merchant).order_by(Merchant.is_demo.desc(), Merchant.shop_no))).scalars().first()
        if m is None:
            raise SystemExit("no merchant in the DB: seed it first (python -m app.scripts.seed)")
        now = svc.utcnow()
        if await s.get(MerchantContact, m.id) is None:
            s.add(MerchantContact(merchant_id=m.id, phone="+919000000001", call_consent_at=now, call_lang=lang,
                                  updated_at=now))
        pool = (await s.execute(select(Pool).join(Sku, Sku.id == Pool.sku_id).where(Pool.status == "open")
                                .order_by(Sku.name != "Cola 2L"))).scalars().first()
        ctx = await svc.pool_context(s, pool) if pool else {"sku": "Cola 2L", "sku_hi": "कोला 2 लीटर"}
        issue_id = None
        if purpose == "issue":
            issue = Issue(pool_id=pool.id if pool else None, distributor_id=pool.distributor_id if pool else None,
                          kind="delayed", note="Truck breakdown", eta="कल शाम 6 बजे", context=ctx, responses={},
                          created_at=now)
            s.add(issue)
            await s.flush()
            issue_id = issue.id
            ctx = {**ctx, "issue_kind": "delayed", "note": issue.note, "eta": issue.eta, "cases": 6}
        # status 'ringing' (not 'queued') so a running worker doesn't also dial it
        call = Call(merchant_id=m.id, to_number="web" if web else "+919000000001", purpose=purpose, lang=lang,
                    context=ctx, issue_id=issue_id, requested_by="merchant" if web else "ops",
                    channel="web" if web else "pstn", status="dialing" if web else "ringing", attempts=1,
                    created_at=now, updated_at=now)
        s.add(call)
        await s.commit()
        print(f"created {purpose} call {call.id} for {m.name} ({m.owner_name})" + (f", issue {issue_id}" if issue_id else ""))
        return call.id


async def report(call_id: uuid.UUID) -> dict:
    from ..core.db import SessionLocal
    from ..models import Call, Issue
    from ..services import calls as svc

    async with SessionLocal() as s:
        c = await s.get(Call, call_id)
        ts = await svc.turns(s, call_id)
        issue = await s.get(Issue, c.issue_id) if c and c.issue_id else None
        # we play the gateway + worker here: close the call like the worker would
        if c and c.status in ("ringing", "dialing", "in_call"):
            c.status = "completed" if c.answered_at else "failed"
            c.ended_at = svc.utcnow()
            await s.commit()
        print("\n--- transcript")
        for t in ts:
            print(f"  {t.at.strftime('%H:%M:%S')} {t.role:6} {t.text}")
        print("--- call:", c.status, "| outcome:", json.dumps(c.outcome, ensure_ascii=False))
        if issue:
            print("--- issue.responses:", json.dumps(issue.responses, ensure_ascii=False))
        return {"status": c.status, "outcome": c.outcome, "turns": len(ts),
                "responses": issue.responses if issue else None}


async def talk(url: str, call_id: uuid.UUID, says: list[str], voice: str, out: Path, hello: bool,
               barge: bool, token: str | None = None) -> list[float]:
    from websockets.asyncio.client import connect

    utts = []
    for text in says:
        pcm = await audio._synth_uncached(text, voice)
        utts.append((text, pcm))
    hello_pcm = await audio._synth_uncached("हेलो?", voice) if hello else b""

    t0 = time.monotonic()
    agent_chunks: list[tuple[float, bytes]] = []  # (playback start, pcm)
    caller_frames: list[tuple[float, bytes]] = []
    state = {"play_end": 0.0, "last_rx": 0.0, "rx_bytes": 0, "closed": False, "clears": 0}
    waiting_since: list[float | None] = [None]
    latencies: list[float] = []

    async with connect(url, compression=None, max_size=2 ** 22) as ws:
        if token is not None:  # the browser's start message (in-app call)
            await ws.send(json.dumps({"type": "start", "mohallaCallId": str(call_id), "token": token}))
        else:
            await ws.send(json.dumps({"type": "start", "callId": f"fake-{uuid.uuid4().hex[:8]}",
                                      "direction": "outgoing", "remoteNumber": "+919000000001",
                                      "deviceId": "fake-caller", "mohallaCallId": str(call_id),
                                      "format": {"encoding": "pcm_s16le", "sampleRate": 16000, "channels": 1,
                                                 "frameMs": 20}}))

        async def receiver():
            try:
                async for msg in ws:
                    now = time.monotonic() - t0
                    if isinstance(msg, bytes):
                        if waiting_since[0] is not None:
                            latencies.append(now - waiting_since[0])
                            print(f"    agent audio {latencies[-1] * 1000:.0f} ms after end of speech")
                            waiting_since[0] = None
                        start = max(now, state["play_end"])
                        agent_chunks.append((start, msg))
                        state["play_end"] = start + audio.pcm_seconds(len(msg))
                        state["last_rx"] = now
                        state["rx_bytes"] += len(msg)
                    else:
                        kind = json.loads(msg).get("type")
                        if kind in ("stop", "error"):
                            print(f"    agent sent {msg}")
                        if kind == "clear":
                            state["clears"] += 1
                            # drop what hadn't played yet
                            kept = []
                            for st, pcm in agent_chunks:
                                if st >= now:
                                    continue
                                played = int((now - st) * audio.BYTES_PER_SECOND) // 2 * 2
                                kept.append((st, pcm[:played]))
                            agent_chunks[:] = kept
                            state["play_end"] = now
                            print("    agent sent clear (barge-in)")
            except Exception:  # noqa: BLE001
                pass
            state["closed"] = True

        rx = asyncio.create_task(receiver())
        frame_i = 0
        silence = b"\x00" * audio.FRAME_BYTES

        async def send_frames(pcm: bytes) -> None:
            nonlocal frame_i
            for i in range(0, len(pcm), audio.FRAME_BYTES):
                frame = pcm[i:i + audio.FRAME_BYTES].ljust(audio.FRAME_BYTES, b"\x00")
                target = frame_i * 0.02
                delay = target - (time.monotonic() - t0)
                if delay > 0:
                    await asyncio.sleep(delay)
                if state["closed"]:
                    return
                try:
                    await ws.send(frame)
                except Exception:  # noqa: BLE001 - the agent hung up
                    state["closed"] = True
                    return
                caller_frames.append((target, frame))
                frame_i += 1

        async def silence_until(cond, timeout: float) -> bool:
            end = time.monotonic() + timeout
            while not state["closed"] and time.monotonic() < end:
                if cond():
                    return True
                await send_frames(silence * 5)
            return False

        def agent_idle() -> bool:
            """The agent has answered the last utterance and finished playing it."""
            now = time.monotonic() - t0
            replied = state["rx_bytes"] > 0 and (waiting_since[0] is None)
            return replied and now > state["play_end"] + 0.8 and now - state["last_rx"] > 1.0

        if hello:
            await send_frames(silence * 25)
            print("  caller: हेलो? (while the opening plays)")
            await send_frames(hello_pcm)
        for n, (text, pcm) in enumerate(utts):
            if barge and n == 0:
                await silence_until(lambda: state["rx_bytes"] > 0 and time.monotonic() - t0 > 6.0, 20)
            else:
                if not await silence_until(agent_idle, 30):
                    print("  (agent never went quiet; speaking anyway)" if not state["closed"] else "  (agent hung up)")
                if state["closed"]:
                    break
                await send_frames(silence * 15)
            print(f"  caller: {text}  ({audio.pcm_seconds(len(pcm)):.1f} s)")
            await send_frames(pcm)
            waiting_since[0] = time.monotonic() - t0
        await silence_until(lambda: state["closed"], 40)
        print("  agent closed the socket (call hung up)" if state["closed"] else "  agent did not hang up within 40 s")
        rx.cancel()

    # stereo timeline: left = caller, right = agent
    total = max([t + audio.pcm_seconds(len(p)) for t, p in agent_chunks + caller_frames] + [0.1])
    n = int(total * audio.SAMPLE_RATE) + 1
    import array

    left, right = array.array("h", bytes(n * 2)), array.array("h", bytes(n * 2))
    for tracks, buf in ((caller_frames, left), (agent_chunks, right)):
        for t, pcm in tracks:
            s = array.array("h", pcm[: len(pcm) // 2 * 2])
            i0 = int(t * audio.SAMPLE_RATE)
            for j in range(min(len(s), n - i0)):
                buf[i0 + j] = s[j]
    inter = array.array("h", bytes(n * 4))
    inter[0::2], inter[1::2] = left, right
    out.write_bytes(audio.to_wav(inter.tobytes(), channels=2))
    print(f"saved {out} ({total:.1f} s, {state['clears']} barge-in clears)")
    return latencies


async def main(a) -> int:
    from ..core import db

    if a.create and not settings.is_sqlite and not a.allow_remote:
        print("refusing --create on a non-SQLite database (pass --allow-remote if you really mean it)")
        return 2
    call_id = await create_call(a.purpose, a.merchant_id, a.lang, a.web) if a.create else uuid.UUID(a.call_id)
    server = None
    url = a.url or f"ws://127.0.0.1:{a.port or settings.call_agent_port}/{'web' if a.web else 'agent'}"
    if a.serve:
        from . import agent

        server = await agent.serve("127.0.0.1", a.port or settings.call_agent_port)
    try:
        from ..models import Call

        async with db.SessionLocal() as s:
            purpose = (await s.get(Call, call_id)).purpose
        says = a.say or DEFAULT_SAY.get(purpose, ["हाँ जी।"])
        token = None
        if a.web:
            from ..services.web_calls import make_token

            token = make_token(call_id)
        lat = await talk(url, call_id, says, a.voice, Path(a.out), a.hello, a.barge, token)
        await asyncio.sleep(1.0)  # let the agent flush its last DB writes
        await report(call_id)
        if lat:
            print("--- latency (end of caller speech -> first agent audio byte): "
                  + ", ".join(f"{x * 1000:.0f} ms" for x in lat)
                  + f"  (includes the agent's {700} ms end-of-speech wait)")
        return 0
    finally:
        if server is not None:
            server.close()
            await server.wait_closed()


def cli() -> None:
    ap = argparse.ArgumentParser(prog="python -m app.calling.fake_caller")
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--call-id")
    g.add_argument("--create", action="store_true", help="create a test call (status ringing) in the DB")
    ap.add_argument("--purpose", default="issue")
    ap.add_argument("--merchant-id")
    ap.add_argument("--lang", default="hi")
    ap.add_argument("--say", action="append", help="caller utterance (repeatable); default depends on purpose")
    ap.add_argument("--voice", default="hi-IN-MadhurNeural", help="edge-tts voice for the caller")
    ap.add_argument("--serve", action="store_true", help="run the agent server in this process")
    ap.add_argument("--port", type=int)
    ap.add_argument("--url", help="agent WebSocket URL (default ws://127.0.0.1:<port>/agent)")
    ap.add_argument("--out", default="fake_call.wav", help="stereo WAV: left = caller, right = agent")
    ap.add_argument("--hello", action="store_true", help="say 'hello?' while the opening line plays")
    ap.add_argument("--barge", action="store_true", help="start the first utterance while the agent is talking")
    ap.add_argument("--web", action="store_true", help="be the merchant's browser: /web path, signed token")
    ap.add_argument("--allow-remote", action="store_true")
    ap.add_argument("-v", "--verbose", action="store_true")
    a = ap.parse_args()
    logging.basicConfig(level=logging.DEBUG if a.verbose else logging.INFO,
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    for noisy in ("httpx", "httpcore", "websockets", "openai", "aiosqlite"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    use_selector_policy()
    sys.exit(asyncio.run(main(a)))


if __name__ == "__main__":
    cli()
