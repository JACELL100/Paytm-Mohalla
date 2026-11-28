"""Run the call worker + agent server:  python -m app.calling  [--no-worker] [--no-agent]

Runs on a selector event loop (psycopg on Windows needs it). Does NOT start the API's background jobs or
the chain relayer: the hosted API owns those on the same database.
"""

from __future__ import annotations

import argparse
import asyncio
import logging

from ..core.config import settings
from ..core.loops import use_selector_policy

log = logging.getLogger("mohalla.calling")


async def watch_loop_lag() -> None:
    """Warn when something blocks the event loop (that would stall call audio for everyone)."""
    import time

    while True:
        t = time.perf_counter()
        await asyncio.sleep(0.1)
        lag = time.perf_counter() - t - 0.1
        if lag > 0.25:
            log.warning("event loop was blocked for %.0f ms", lag * 1000)


async def main(worker_on: bool = True, agent_on: bool = True) -> None:
    from . import agent, store
    from .worker import Worker

    problem = await store.tables_ready()
    if problem:
        log.error("%s. Create them with: python -m app.scripts.init_db", problem)
        return
    if not settings.openline_api_key:
        log.warning("OPENLINE_API_KEY is not set: the gateway will refuse requests")
    if not settings.groq_api_key:
        log.warning("GROQ_API_KEY is not set: no speech-to-text, the agent can only speak")
    db = settings.database_url.split("@")[-1].split("?")[0] if "@" in settings.database_url else settings.database_url
    log.info("database: %s | gateway: %s | agent url given to the gateway: %s", db, settings.openline_url,
             settings.call_agent_ws_url)
    server = await agent.serve() if agent_on else None
    lag = asyncio.create_task(watch_loop_lag())
    try:
        if worker_on:
            await Worker().run()
        else:
            await asyncio.Future()
    finally:
        lag.cancel()
        if server is not None:
            server.close()
            await server.wait_closed()


def cli() -> None:
    ap = argparse.ArgumentParser(prog="python -m app.calling")
    ap.add_argument("--no-worker", action="store_true", help="only run the agent WebSocket server")
    ap.add_argument("--no-agent", action="store_true", help="only run the claim/dial loop")
    ap.add_argument("-v", "--verbose", action="store_true")
    a = ap.parse_args()
    logging.basicConfig(level=logging.DEBUG if a.verbose else logging.INFO,
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    for noisy in ("httpx", "httpcore", "websockets", "openai", "sqlalchemy", "aiosqlite", "psycopg"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    use_selector_policy()
    try:
        asyncio.run(main(not a.no_worker, not a.no_agent))
    except KeyboardInterrupt:
        log.info("stopped")


if __name__ == "__main__":
    cli()
