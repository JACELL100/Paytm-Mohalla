"""In-app calls: the merchant's browser connects to ws(s)://<agent>/web and talks to the same voice agent.

Protocol (same raw format as the OpenLine gateway, so CallSession runs it unchanged):
  browser -> us : {"type":"start", "mohallaCallId": "<calls.id>", "token": "<from the API>"}, then binary
                  PCM16 mono 16 kHz frames (any length; 20 ms is typical); {"type":"stop"} when they hang up.
  us -> browser : binary PCM16 mono 16 kHz (play in order, gapless); {"type":"clear"} = drop unplayed audio
                  (barge-in); {"type":"stop"} = the agent ended the call (let queued audio finish, then close);
                  {"type":"error","reason":...} before closing a connection we refuse.
The token (HMAC of call id + expiry with WEB_CALL_SECRET) is issued by the API (POST /m/web-call or
/calls/{id}/web-accept). This server is public through the tunnel, so nothing works without it.
Unlike phone calls (finalised by the worker that dialled them), a web session marks its own call completed.
"""

from __future__ import annotations

import asyncio
import json
import logging

from ..services import web_calls
from ..services.calls import FINAL, utcnow
from . import store
from .agent import CallSession

log = logging.getLogger("mohalla.calling.web")

HANGUP_POLL_S = 1.5


class WebCallSession(CallSession):
    async def _refuse(self, reason: str) -> None:
        try:
            await asyncio.wait_for(self.ws.send(json.dumps({"type": "error", "reason": reason})), 2)
        except Exception:  # noqa: BLE001
            pass

    async def _admit(self, start: dict, call) -> bool:
        if call.channel != "web":
            log.warning("web: call %s is a phone call: refused", call.id)
            await self._refuse("not an in-app call")
            return False
        if not web_calls.check_token(call.id, start.get("token")):
            log.warning("web: bad or expired token for call %s", call.id)
            await self._refuse("bad or expired token")
            return False
        if call.status not in ("ringing", "dialing"):
            log.warning("web: call %s is already %s: refused", call.id, call.status)
            await self._refuse(f"call is {call.status}")
            return False
        self.tasks.append(asyncio.create_task(self._watch_hangup()))
        log.info("web: browser joined call %s (%s)", call.id, call.purpose)
        return True

    async def _watch_hangup(self) -> None:
        """Ops pressed "End call" (cancel sets context.hangup_requested on a live call): close the socket."""
        while not self.ending:
            await asyncio.sleep(HANGUP_POLL_S)
            try:
                row = await store.get_call(self.call_id)
            except Exception as e:  # noqa: BLE001
                log.debug("web: hangup poll failed: %s", e)
                continue
            if row is None or row.status in FINAL or (row.context or {}).get("hangup_requested"):
                log.info("web: call %s ended from outside (%s)", self.call_id, row.status if row else "gone")
                await self._close()
                return

    async def _close(self) -> None:
        if self.closed:
            return
        try:  # tell the browser we're done (it lets queued audio finish, then hangs up)
            await asyncio.wait_for(self.ws.send(json.dumps({"type": "stop"})), 2)
        except Exception:  # noqa: BLE001
            pass
        await super()._close()

    def _final_writes(self) -> None:
        if self.brain is None or self.call_id is None:
            return  # never started (refused): leave the row alone
        cid = self.call_id
        self.db(lambda: store.update_call(cid, only_if_status=("ringing", "dialing", "in_call"), status="completed",
                                          ended_at=utcnow(), error=None))
