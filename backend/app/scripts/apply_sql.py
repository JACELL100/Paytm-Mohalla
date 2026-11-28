"""Apply an additive SQL migration file to DATABASE_URL:  python -m app.scripts.apply_sql <file.sql> [--check t1,t2]

Statements are split on ';' at line ends and run in one transaction. Only meant for idempotent, additive files
(CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS / ENABLE ROW LEVEL SECURITY). Refuses anything that
drops, truncates or deletes. --check prints the row count of the given tables afterwards.
"""

from __future__ import annotations

import argparse
import asyncio
import re
from pathlib import Path

from sqlalchemy import text

from ..core.db import engine
from ..core.loops import use_selector_policy

FORBIDDEN = re.compile(r"\b(drop|truncate|delete|reset)\b", re.I)


def statements(sql: str) -> list[str]:
    body = "\n".join(line for line in sql.splitlines() if not line.strip().startswith("--"))
    return [s.strip() for s in re.split(r";\s*(?:\n|$)", body) if s.strip()]


async def apply(path: Path, check: list[str]) -> None:
    stmts = statements(path.read_text(encoding="utf-8"))
    bad = [s for s in stmts if FORBIDDEN.search(s)]
    if bad:
        raise SystemExit(f"refusing: destructive statement in {path.name}: {bad[0][:80]}")
    async with engine.begin() as conn:
        for s in stmts:
            await conn.execute(text(s))
            print("ok:", " ".join(s.split())[:90])
    async with engine.connect() as conn:
        for t in check:
            n = (await conn.execute(text(f"select count(*) from {t}"))).scalar()
            print(f"{t}: {n} rows")
    await engine.dispose()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("file")
    ap.add_argument("--check", default="")
    a = ap.parse_args()
    use_selector_policy()
    asyncio.run(apply(Path(a.file), [t for t in a.check.split(",") if re.fullmatch(r"[a-z_]+", t)]))


if __name__ == "__main__":
    main()
