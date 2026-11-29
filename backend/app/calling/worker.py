"""Call worker loop: claim queued calls, dial through OpenLine, follow each call to the end, heartbeat.

One call at a time (a phone handles one). Status flow written here:
  queued -> dialing (claimed, attempts += 1) -> ringing (gateway dialing) -> [agent sets in_call] ->
  completed | no_answer | failed | cancelled, or back to queued with not_before = now + CALL_RETRY_MINUTES.
Phone offline / gateway down: the call stays queued with error "Phone line offline" (no attempt counted).
Nothing here raises out of the loops: gateway restarts and DB blips are logged and retried.
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from datetime import timedelta

import httpx
from sqlalchemy import or_, select, update

from ..core import clock
from ..core.config import settings
from ..models import Call
from ..services.calls import utcnow
from . import audio, clients, store
from .brain import opening_for
from .gateway import FINAL_STATES, DeviceOffline, Gateway, GatewayError, audio_state, pick_device

log = logging.getLogger("mohalla.calling.worker")

LIVE = ("dialing", "ringing", "in_call")
OFFLINE = "Phone line offline"
GATEWAY_DOWN = "Phone gateway not running"
AUDIO_NOT_READY = "Phone call audio not ready (open the OpenLine app on Wi-Fi: Call audio should say Ready)"
RESTARTED = "Call worker restarted"
NO_AUDIO = "Answered, but the call audio didn't connect (check the OpenLine app's Call audio step)"


class Worker:
    def __init__(self, gateway: Gateway | None = None, *, poll_s: float = 2.0, monitor_s: float = 1.0,
                 heartbeat_s: float = 5.0, audio_timeout_s: float = 20.0, dial_timeout_s: float = 75.0,
                 hangup_grace_s: float = 15.0, prefetch: bool = True):
        self.gw = gateway or Gateway()
        self.poll_s, self.monitor_s, self.heartbeat_s = poll_s, monitor_s, heartbeat_s
        self.audio_timeout_s, self.dial_timeout_s, self.hangup_grace_s = audio_timeout_s, dial_timeout_s, hangup_grace_s
        self.prefetch = prefetch
        self.active_call_id: uuid.UUID | None = None
        self._last_sync = 0.0
        self._last_housekeeping = -1e9
        self.housekeeping_s = 30.0
        self._web_prefetched: set[uuid.UUID] = set()

    # ---------------------------------------------------------------- loops
    async def run(self) -> None:
        try:
            await self.recover()
        except Exception as e:  # noqa: BLE001
            log.warning("recovery skipped: %s", e)
        loops = [self._claim_loop(), self._heartbeat_loop(), self._web_loop()]
        if settings.call_scheduler:
            from .reminders import Scheduler

            log.info("reminder scheduler on (every %.0f s)", settings.call_scheduler_interval_seconds)
            loops.append(Scheduler().run())
        await asyncio.gather(*loops)

    async def _web_loop(self) -> None:
        """In-app calls (separate from the claim loop, which is busy for the length of a phone call):
        expire unanswered ones and synthesize each new call's opening while the app rings."""
        while True:
            try:
                await self.web_tick()
            except Exception as e:  # noqa: BLE001
                log.warning("web loop: %s: %s", type(e).__name__, str(e)[:200])
            await asyncio.sleep(self.poll_s)

    async def web_tick(self) -> int:
        from ..services import web_calls

        seen = self._web_prefetched
        cutoff = utcnow() - timedelta(minutes=2)

        async def go(s):
            await web_calls.expire_web_calls(s)
            q = select(Call).where(Call.channel == "web", Call.status.in_(("ringing", "dialing")),
                                   Call.created_at > cutoff)
            return list((await s.execute(q)).scalars().all())

        fresh = [c for c in await store.run(go, what="web calls") if c.id not in seen]
        for c in fresh:
            seen.add(c.id)
            if self.prefetch:
                call, m = await store.load_call(c.id)
                audio.prefetch_text(opening_for(call, m), lang=call.lang)
        if len(seen) > 500:
            seen.clear()
        return len(fresh)

    async def _claim_loop(self) -> None:
        while True:
            try:
                await self.tick()
            except Exception as e:  # noqa: BLE001 - DB blip etc.: log and keep going
                log.warning("claim loop: %s: %s", type(e).__name__, str(e)[:200])
            await asyncio.sleep(self.poll_s)

    async def _heartbeat_loop(self) -> None:
        while True:
            try:
                data = await self.health()
                await store.heartbeat(data)
            except Exception as e:  # noqa: BLE001
                log.warning("heartbeat: %s: %s", type(e).__name__, str(e)[:200])
            await self.sync_clock()
            await asyncio.sleep(self.heartbeat_s)

    # ---------------------------------------------------------------- health
    async def device_status(self) -> tuple[dict | None, str | None, dict]:
        """(device to dial with, reason we can't dial, heartbeat data)."""
        try:
            devices = await self.gw.devices()
        except GatewayError as e:
            return None, GATEWAY_DOWN, {"gateway_online": False, "phone_connected": False, "audio_ready": False,
                                        "device": None, "health": None, "reason": str(e)[:200]}
        dev = pick_device(devices, settings.openline_device_id or None)
        if dev is None:
            return None, OFFLINE, {"gateway_online": True, "phone_connected": False, "audio_ready": False,
                                   "device": None, "health": None, "reason": OFFLINE}
        h = dev.get("health") or {}
        a = audio_state(dev)
        data = {"gateway_online": True, "phone_connected": True, "audio_ready": a == "running",
                "device": {"id": dev.get("id"), "name": dev.get("name")},
                "health": {k: h.get(k) for k in ("battery", "charging", "signal", "carrier", "network", "audio", "model")
                           if h.get(k) is not None} or None,
                "latency_ms": dev.get("latencyMs"), "reason": None}
        if a is not None and a != "running" and settings.call_require_audio:
            data["reason"] = AUDIO_NOT_READY
            return None, AUDIO_NOT_READY, data
        return dev, None, data

    async def health(self) -> dict:
        _, _, data = await self.device_status()
        data["active_call_id"] = str(self.active_call_id) if self.active_call_id else None
        return data

    async def sync_clock(self) -> None:
        """Copy the demo clock from the hosted API (pending actions and pool deadlines use it)."""
        url = settings.call_clock_sync_url
        if not url or not settings.demo_mode or time.monotonic() - self._last_sync < 15:
            return
        self._last_sync = time.monotonic()
        try:
            async with httpx.AsyncClient(timeout=10) as c:
                st = (await c.get(url.rstrip("/") + "/demo/state")).json()
            if st.get("demo_mode") and st.get("now"):
                clock.clock.set_iso(st["now"])
        except Exception as e:  # noqa: BLE001
            log.info("demo clock sync failed (%s); using the local clock", type(e).__name__)

    # ---------------------------------------------------------------- claiming
    async def expire_stale(self) -> None:
        cutoff = utcnow() - timedelta(minutes=settings.call_queue_ttl_minutes)

        async def go(s):
            await s.execute(update(Call).where(Call.status == "queued", Call.created_at < cutoff).values(
                status="failed", error=f"Expired: still queued after {settings.call_queue_ttl_minutes} minutes",
                ended_at=utcnow(), updated_at=utcnow()))

        await store.run(go, what="expire stale calls")

    async def next_queued(self) -> Call | None:
        now = utcnow()

        async def go(s):
            # channel='web' calls ring the merchant's app; they must never be dialled on the phone
            q = (select(Call).where(Call.status == "queued", Call.channel != "web",
                                    or_(Call.not_before.is_(None), Call.not_before <= now))
                 .order_by(Call.created_at).limit(1))
            return (await s.execute(q)).scalars().first()

        return await store.run(go, what="find queued call")

    async def tick(self) -> uuid.UUID | None:
        """One claim attempt. Returns the id of the call it placed (after following it to the end)."""
        if time.monotonic() - self._last_housekeeping >= self.housekeeping_s:
            self._last_housekeeping = time.monotonic()
            await self.expire_stale()
            await self.expire_stuck()
        call = await self.next_queued()
        if call is None:
            return None
        dev, reason, _ = await self.device_status()
        if dev is None:
            if call.error != reason:
                await store.update_call(call.id, only_if_status=("queued",), error=reason)
                log.info("call %s waiting: %s", call.id, reason)
            return None
        claimed = await store.update_call(call.id, only_if_status=("queued",), status="dialing",
                                          attempts=call.attempts + 1, error=None, not_before=None,
                                          gateway_call_id=None, answered_at=None, ended_at=None)
        if not claimed:
            return None
        await self.place(call.id, dev)
        return call.id

    async def place(self, call_id: uuid.UUID, dev: dict) -> None:
        self.active_call_id = call_id
        try:
            call, m = await store.load_call(call_id)
            if self.prefetch:  # synthesize the opening while it rings: it plays the instant they answer
                audio.prefetch_text(opening_for(call, m), lang=call.lang)
                self._warm_task = asyncio.create_task(clients.warm())  # and open the STT/LLM connections
            log.info("dialing call %s (%s, attempt %d) via %s", call_id, call.purpose, call.attempts, dev.get("id"))
            try:
                g = await self.gw.create_call(dev["id"], call.to_number, str(call_id),
                                              metadata={"purpose": call.purpose})
            except (DeviceOffline, GatewayError) as e:
                if isinstance(e, DeviceOffline) or e.unreachable:
                    await store.update_call(call_id, status="queued", attempts=call.attempts - 1,
                                            error=OFFLINE if isinstance(e, DeviceOffline) else GATEWAY_DOWN)
                else:
                    await store.update_call(call_id, status="failed", error=f"Gateway refused the call: {e}"[:300],
                                            ended_at=utcnow())
                log.warning("call %s not placed: %s", call_id, e)
                return
            await store.update_call(call_id, gateway_call_id=str(g["id"]))
            await self.monitor(call_id, str(g["id"]))
        finally:
            self.active_call_id = None

    # ---------------------------------------------------------------- following a call
    async def monitor(self, call_id: uuid.UUID, gid: str) -> str:
        t0 = time.monotonic()
        answered_t: float | None = None
        hangup_t: float | None = None
        reason: str | None = None
        gw_down_since: float | None = None
        while True:
            await asyncio.sleep(self.monitor_s)
            now = time.monotonic()
            try:
                gc = await self.gw.get_call(gid)
                gw_down_since = None
            except GatewayError as e:
                if e.status == 404:
                    gc = {"state": "ended"}
                else:
                    gw_down_since = gw_down_since or now
                    if now - gw_down_since < 90:
                        continue
                    gc, reason = {"state": "failed"}, reason or "gateway_lost"
            try:
                row = await store.get_call(call_id)
            except Exception as e:  # noqa: BLE001
                log.warning("monitor: DB read failed: %s", e)
                continue
            if row is None:
                return "gone"
            state = gc.get("state")
            agent_live = row.status == "in_call" or row.answered_at is not None
            if (gc.get("answeredAt") or agent_live) and answered_t is None:
                answered_t = now
            if state in FINAL_STATES or (hangup_t is not None and now - hangup_t > self.hangup_grace_s):
                return await self.finalize(row, gc, answered_t is not None, reason)
            if row.status == "dialing" and state in ("dialing", "ringing"):
                await store.update_call(call_id, only_if_status=("dialing",), status="ringing")
            if hangup_t is None:
                if (row.context or {}).get("hangup_requested"):
                    reason = "cancelled"
                elif answered_t is not None and not agent_live and now - answered_t > self.audio_timeout_s:
                    reason = "no_audio"
                elif answered_t is None and now - t0 > self.dial_timeout_s:
                    reason = "no_answer"
                elif answered_t is not None and now - answered_t > settings.call_max_seconds + 10:
                    reason = "too_long"
                if reason:
                    log.info("hanging up call %s (%s)", call_id, reason)
                    hangup_t = now
                    try:
                        await self.gw.hangup(gid)
                    except GatewayError as e:
                        log.warning("hangup failed: %s", e)

    async def finalize(self, row: Call, gc: dict, answered: bool, reason: str | None) -> str:
        now = utcnow()
        state = gc.get("state")
        agent_live = row.status == "in_call" or row.answered_at is not None
        values: dict = {"ended_at": now}
        if reason == "cancelled":
            values.update(status="cancelled")
        elif answered and agent_live:
            values.update(status="completed")
        elif answered:  # picked up, but our agent never got the audio
            values.update(status="failed", error=NO_AUDIO)
        else:
            err = {"failed": "Call failed", "rejected": "Call declined"}.get(state, "No answer")
            if reason == "gateway_lost":
                err = "Lost contact with the phone gateway"
            if row.attempts < settings.call_max_attempts:
                retry = now + timedelta(minutes=settings.call_retry_minutes)
                values = {"status": "queued", "not_before": retry, "ended_at": None,
                          "error": f"{err}; retrying in {settings.call_retry_minutes} min"}
            else:
                values.update(status="failed" if state == "failed" else "no_answer", error=err)
        if values.get("status") == "completed":
            values["error"] = None
        await store.update_call(row.id, only_if_status=LIVE, **values)
        log.info("call %s -> %s%s", row.id, values["status"], f" ({values['error']})" if values.get("error") else "")
        return values["status"]

    # ---------------------------------------------------------------- crash recovery
    async def _settle_orphans(self, *, older_than: timedelta | None) -> int:
        """Live calls this worker doesn't own: hang up the gateway call if it's still live, then mark them
        failed ("Call worker restarted") so the UI stops showing them as active."""
        async def go(s):
            q = select(Call).where(Call.status.in_(LIVE))
            if self.active_call_id:
                q = q.where(Call.id != self.active_call_id)
            if older_than is not None:
                q = q.where(Call.updated_at < utcnow() - older_than)
            return list((await s.execute(q)).scalars().all())

        rows = await store.run(go, what="find orphaned calls")
        for row in rows:
            if row.gateway_call_id:
                try:
                    gc = await self.gw.get_call(row.gateway_call_id)
                    if gc.get("state") not in FINAL_STATES:
                        await self.gw.hangup(row.gateway_call_id)
                except GatewayError:
                    pass
            await store.update_call(row.id, only_if_status=LIVE, status="failed", error=RESTARTED, ended_at=utcnow())
            log.info("settled orphaned call %s (was %s)", row.id, row.status)
        return len(rows)

    async def recover(self) -> None:
        """At startup nothing is ours yet: every dialing/ringing/in_call row is left over from a dead worker."""
        await self._settle_orphans(older_than=None)

    async def expire_stuck(self) -> None:
        """Guard: any other call active (no updates) for longer than CALL_MAX_SECONDS + 60 s."""
        await self._settle_orphans(older_than=timedelta(seconds=settings.call_max_seconds + 60))
