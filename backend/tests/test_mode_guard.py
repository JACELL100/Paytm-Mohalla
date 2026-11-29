"""Regression: a demo-mode API sharing the database (demo clock weeks ahead) must not fail a real pool when a
pending commit is confirmed (found in the final-round e2e run: real pools were failed seconds after starting)."""

from __future__ import annotations

import uuid
from datetime import timedelta

from app.core import clock
from app.core.config import settings
from app.core.db import SessionLocal
from app.models import Merchant, PendingAction, Pool
from app.services import actions

from .test_live import _cola_scheme, _distributor, _shop, live, sb  # noqa: F401  (live = fixture)


async def test_confirm_in_demo_mode_never_fails_a_real_pool(live, monkeypatch):
    c = live
    a = await _shop(c, "a@x.test", "TEST Asha Kirana", 19.1136, 72.8817)
    await _shop(c, "b@x.test", "TEST Bala Store", 19.1156, 72.8827)
    await _distributor(c)
    s = await _cola_scheme(c)
    pool = (await c.post(f"/d/schemes/{s['id']}/start-pool", headers=sb("dist@x.test"),
                         json={"target_cases": 4, "deadline_hours": 1})).json()["pool"]
    act = (await c.post(f"/pools/{pool['id']}/commit", headers=sb("a@x.test"),
                        json={"cases": 2, "use_credit": True})).json()
    monkeypatch.setattr(settings, "demo_mode", True)  # demo clock = 26 Dec, far past the real deadline
    async with SessionLocal() as s2:
        m = await s2.get(Merchant, uuid.UUID(a["merchant"]["id"]))
        pa = await s2.get(PendingAction, uuid.UUID(act["id"]))
        pa.expires_at = clock.now() + timedelta(minutes=5)  # keep the action valid on the demo clock
        await s2.commit()
        out = await actions.confirm(s2, m, act["id"])
        assert out["pool"]["status"] == "open" and out["pool"]["committed_cases"] == 2
    async with SessionLocal() as s3:
        assert (await s3.get(Pool, uuid.UUID(pool["id"]))).status == "open"
