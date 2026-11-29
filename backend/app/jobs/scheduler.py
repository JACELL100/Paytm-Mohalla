"""Background loops (asyncio tasks inside the API process):
- relayer:  every RELAYER_INTERVAL_SECONDS (0.5 s) - sends / simulates queued chain txs
- closer:   every JOB_INTERVAL_SECONDS (10 s)     - fails open pools past their deadline
- supply:   every 60 s - Supply Risk Engine: re-reads signals; every SUPPLY_RISK_REFRESH_MINUTES it fetches
            news, commodity prices and weather again (services/supply_risk.py)
"""

from __future__ import annotations

import asyncio
import logging

from ..chain import relayer
from ..core.config import settings
from ..core.db import SessionLocal
from ..services import pools, supply_risk, telegram

log = logging.getLogger("mohalla.jobs")


async def _loop(name: str, interval: float, fn) -> None:
    while True:
        try:
            async with SessionLocal() as s:
                await fn(s)
        except asyncio.CancelledError:
            raise
        except Exception as e:  # noqa: BLE001 - keep the loop alive
            log.warning("%s loop error: %s", name, e)
        await asyncio.sleep(interval)


def start() -> list[asyncio.Task]:
    tasks: list[asyncio.Task] = []
    if settings.background_jobs:
        tasks.extend([
            asyncio.create_task(_loop("relayer", settings.relayer_interval_seconds, relayer.tick)),
            asyncio.create_task(_loop("closer", settings.job_interval_seconds, pools.close_expired)),
        ])
        if settings.supply_risk_enabled:
            tasks.append(asyncio.create_task(_loop("supply", 60.0, supply_risk.tick)))
    # Telegram allows ONE getUpdates poller per bot token. Poll only where the background jobs run (Render),
    # so a teammate's local backend (BACKGROUND_JOBS=false) never steals the bot's messages.
    if settings.background_jobs and telegram.enabled() and settings.telegram_polling:
        tasks.append(asyncio.create_task(telegram.poll_loop()))
    return tasks


async def stop(tasks: list[asyncio.Task]) -> None:
    for t in tasks:
        t.cancel()
    for t in tasks:
        try:
            await t
        except (asyncio.CancelledError, Exception):  # noqa: BLE001
            pass
