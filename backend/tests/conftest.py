"""Test setup: a throwaway SQLite DB seeded once per session; the demo state is reset before each test.
The demo clock is frozen (DEMO_CLOCK_RATE=0) and background loops are off so tests are deterministic."""

from __future__ import annotations

import asyncio
import os
import tempfile
from pathlib import Path

_tmp = Path(tempfile.mkdtemp(prefix="mohalla-test-"))
# Isolation: backend/.env (the developer's live settings: Supabase, Sepolia keys, MIN_POOL_SHOPS=2, ...) is NOT read,
# and every setting that could reach a network service or change behaviour is pinned here, before any app import.
os.environ.update({
    "MOHALLA_NO_DOTENV": "1",
    "DATABASE_URL": f"sqlite+aiosqlite:///{(_tmp / 'test.db').as_posix()}", "PG_DRIVER": "auto",
    "AUTH_MODE": "dev", "SUPABASE_URL": "", "SUPABASE_ANON_KEY": "", "SUPABASE_SERVICE_ROLE_KEY": "",
    "DEMO_MODE": "true", "DEMO_CLOCK_RATE": "0", "DEMO_NOW": "2026-12-26T09:00:00+05:30",
    "DEMO_POOL_DEADLINE_MINUTES": "3", "ENGINE_POOL_DEADLINE_MINUTES": "120", "MIN_POOL_SHOPS": "5",
    "OPS_EMAILS": "", "STARTER_CREDIT_PAISE": "1500000",
    "BACKGROUND_JOBS": "false", "CALL_SCHEDULER": "false",
    "GROQ_API_KEY": "", "OPENROUTER_API_KEY": "", "OPENLINE_API_KEY": "",
    "CALL_CLOCK_SYNC_URL": "", "WEB_CALL_SECRET": "",
    "CHAIN_MODE": "off", "RPC_URL": "", "SEPOLIA_RPC_URL": "", "OPERATOR_PRIVATE_KEY": "", "MERCHANT_MNEMONIC": "",
    "TINR_ADDRESS": "", "POOLS_ADDRESS": "", "TREASURY_ADDRESS": "", "EAS_SCHEMA_DELIVERY_UID": "",
    "EAS_SCHEMA_COMMITMENT_UID": "", "FEE_BPS": "100", "DELIVERY_LEDGER_ADDRESS": "",
    "PUBLIC_APP_URL": "https://paytm-mohalla.vercel.app", "DELIVERY_QR_TTL_HOURS": "24",
    "QR_HMAC_SECRET": "mohalla-test-qr-secret", "FRONTEND_ORIGIN": "", "FRONTEND_ORIGIN_REGEX": "",
    "PUBLIC_API_URL": "http://localhost:8000",
    "WEATHER_LIVE": "false", "PAYTM_MID": "", "PAYTM_MERCHANT_KEY": "",
})

import httpx  # noqa: E402
import pytest  # noqa: E402
import pytest_asyncio  # noqa: E402

from app.core.db import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.scripts.init_db import init  # noqa: E402
from app.services import seed  # noqa: E402


def _seed_once() -> None:
    async def go():
        await init(drop=True)
        async with SessionLocal() as s:
            await seed.seed_static(s)
    asyncio.run(go())


@pytest.fixture(scope="session", autouse=True)
def seeded_db():
    _seed_once()
    yield


@pytest_asyncio.fixture
async def client():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        r = await c.post("/demo/reset", headers=auth("ops"))
        assert r.status_code == 200, r.text
        yield c


def auth(role: str) -> dict:
    return {"Authorization": f"Bearer dev-{role}"}


M, D, O = auth("merchant"), auth("distributor"), auth("ops")
