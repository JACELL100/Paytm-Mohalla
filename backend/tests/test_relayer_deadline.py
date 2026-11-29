"""Regression: a demo-mode relayer (demo clock weeks ahead) must give a LIVE pool its real on-chain deadline, not the
120 s minimum (create_pool measured the live deadline against the demo clock)."""

from __future__ import annotations

import time
import uuid
from types import SimpleNamespace

from app.chain import relayer
from app.core.config import settings
from app.core.db import SessionLocal

from .test_live import _cola_scheme, _distributor, _shop, live, sb  # noqa: F401  (live = fixture)


async def test_live_pool_onchain_deadline_uses_wall_clock(live, monkeypatch):
    c = live
    await _shop(c, "a@x.test", "TEST Asha Kirana", 19.1136, 72.8817)
    await _shop(c, "b@x.test", "TEST Bala Store", 19.1156, 72.8827)
    await _distributor(c)
    s = await _cola_scheme(c)
    pool = (await c.post(f"/d/schemes/{s['id']}/start-pool", headers=sb("dist@x.test"),
                         json={"target_cases": 4, "deadline_hours": 2})).json()["pool"]
    monkeypatch.setattr(settings, "demo_mode", True)  # the relayer runs in a demo-mode API (clock = 26 Dec)
    async with SessionLocal() as s2:
        p, info = await relayer._pool_info(s2, pool["id"])
    assert not p.is_simulated and 7000 < info["secs_left"] <= 7200

    sent = {}
    cc = relayer.ChainClient.__new__(relayer.ChainClient)  # no RPC: fake web3 bits
    cc.Web3 = SimpleNamespace(to_checksum_address=lambda a: a)
    cc.w3 = SimpleNamespace(eth=SimpleNamespace(get_block=lambda _b: {"timestamp": int(time.time())}))
    cc.pools = SimpleNamespace(functions=SimpleNamespace(createPool=lambda *a: sent.setdefault("args", a)))
    cc.send = lambda fn, kind: "0x" + "00" * 32
    _h, _x, meta = cc.create_pool({"pool_id_hex": "0x" + uuid.uuid4().hex * 2, "supplier": "0x" + "ab" * 20,
                                   "unit_price": 1, "target": 4}, info)
    assert meta["chain_deadline"] - time.time() > 7000  # was now + 120 s before the fix
