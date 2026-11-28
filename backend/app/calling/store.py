"""Database writes for the call worker and agent.

Every helper opens its own short session (no session is held for the length of a call: the Supabase
pooler runs in transaction mode) and retries a couple of times on connection blips. Status changes are
targeted UPDATE statements, so the worker and the agent never overwrite each other's columns.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from typing import Any, Awaitable, Callable, TypeVar

from sqlalchemy import select, update
from sqlalchemy.exc import DBAPIError, OperationalError

from ..core import db
from ..models import Call, CallTurn, Issue, Merchant, WorkerStatus
from ..services.calls import utcnow

log = logging.getLogger("mohalla.calling.store")
T = TypeVar("T")


async def run(fn: Callable[[Any], Awaitable[T]], attempts: int = 3, what: str = "db") -> T:
    """Run fn(session) in a fresh session; commit; retry on connection errors."""
    delay = 0.3
    for i in range(attempts):
        try:
            async with db.SessionLocal() as s:
                out = await fn(s)
                await s.commit()
                return out
        except (OperationalError, DBAPIError, OSError, asyncio.TimeoutError) as e:
            if i == attempts - 1:
                raise
            log.warning("%s failed (%s), retrying", what, type(e).__name__)
            await asyncio.sleep(delay)
            delay *= 3
    raise RuntimeError("unreachable")


async def update_call(call_id: uuid.UUID, only_if_status: tuple[str, ...] | None = None, **values) -> bool:
    values.setdefault("updated_at", utcnow())

    async def go(s):
        q = update(Call).where(Call.id == call_id)
        if only_if_status:
            q = q.where(Call.status.in_(only_if_status))
        return (await s.execute(q.values(**values))).rowcount == 1

    return await run(go, what="update call")


async def get_call(call_id: uuid.UUID) -> Call | None:
    async def go(s):
        return await s.get(Call, call_id)

    return await run(go, what="get call")


async def load_call(call_id: uuid.UUID) -> tuple[Call | None, Merchant | None]:
    async def go(s):
        c = await s.get(Call, call_id)
        m = await s.get(Merchant, c.merchant_id) if c and c.merchant_id else None
        return c, m

    return await run(go, what="load call")


async def add_turn(call_id: uuid.UUID, role: str, text: str) -> None:
    async def go(s):
        s.add(CallTurn(call_id=call_id, role=role, text=text[:2000], at=utcnow()))

    await run(go, what="add turn")


async def merge_outcome(call_id: uuid.UUID, **fields) -> dict:
    """outcome = {**outcome, **fields}; `actions` entries are appended, not replaced."""
    async def go(s):
        c = await s.get(Call, call_id)
        if c is None:
            return {}
        out = dict(c.outcome or {})
        acts = list(out.get("actions") or [])
        for a in fields.pop("actions", []) or []:
            if a not in acts:
                acts.append(a)
        out.update({k: v for k, v in fields.items() if v is not None})
        if acts:
            out["actions"] = acts
        c.outcome = out
        c.updated_at = utcnow()
        return out

    return await run(go, what="save outcome")


async def save_issue_response(issue_id: uuid.UUID, merchant_id: uuid.UUID, choice: str, note: str | None) -> None:
    async def go(s):
        i = await s.get(Issue, issue_id)
        if i is None:
            return
        i.responses = {**(i.responses or {}),
                       str(merchant_id): {"choice": choice, "note": note or "", "at": utcnow().isoformat()}}

    await run(go, what="save issue response")


async def heartbeat(data: dict) -> None:
    async def go(s):
        ws = await s.get(WorkerStatus, 1)
        if ws is None:
            s.add(WorkerStatus(id=1, updated_at=utcnow(), data=data))
        else:
            ws.data, ws.updated_at = data, utcnow()

    await run(go, attempts=1, what="heartbeat")


async def tables_ready() -> str | None:
    """None if the call tables exist, else a message saying what to do."""
    try:
        async def go(s):
            await s.execute(select(Call.id).limit(1))
            await s.execute(select(WorkerStatus.id).limit(1))
        await run(go, attempts=2, what="check tables")
        return None
    except Exception as e:  # noqa: BLE001
        return f"call tables missing or DB unreachable ({type(e).__name__}: {str(e)[:160]})"
