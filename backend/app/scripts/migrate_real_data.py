"""Apply supabase/migrations/20261129_B_real_data.sql (additive, idempotent: CREATE ... IF NOT EXISTS + RLS on).

    python -m app.scripts.migrate_real_data          # against DATABASE_URL
    python -m app.scripts.migrate_real_data --check  # only list which of the tables exist
"""

from __future__ import annotations

import argparse
import asyncio

from sqlalchemy import text

from ..core.config import REPO_ROOT
from ..core.db import engine
from ..core.loops import use_selector_policy

SQL = REPO_ROOT / "supabase" / "migrations" / "20261129_B_real_data.sql"
TABLES = ("sales_uploads", "wallet_topups", "merchant_paytm_links", "paytm_payments")


def statements() -> list[str]:
    body = "\n".join(line for line in SQL.read_text(encoding="utf-8").splitlines() if not line.strip().startswith("--"))
    return [s.strip() for s in body.split(";") if s.strip()]


async def run(check: bool) -> None:
    async with engine.begin() as conn:
        if engine.dialect.name != "postgresql":
            raise SystemExit("This migration is for Postgres (Supabase). SQLite gets the tables from create_all.")
        if not check:
            for s in statements():
                await conn.execute(text(s))
        rows = (await conn.execute(text(
            "select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace "
            "where n.nspname = 'public' and c.relname = any(:t)"), {"t": list(TABLES)})).all()
    await engine.dispose()
    found = {r[0]: r[1] for r in rows}
    for t in TABLES:
        print(f"{t:24s} {'exists' if t in found else 'MISSING'}{'  rls=on' if found.get(t) else ''}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    use_selector_policy()
    asyncio.run(run(a.check))


if __name__ == "__main__":
    main()
