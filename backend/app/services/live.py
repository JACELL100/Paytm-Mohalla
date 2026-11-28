"""Live mode (DEMO_MODE=false): real sign-ups only, no invented activity.

Seeded sandbox rows carry `is_simulated=true` (merchants, distributors, pools). In live mode every read that a
merchant, distributor or ops user sees goes through these helpers so only real rows are visible.
"""

from __future__ import annotations

from sqlalchemy import true

from ..core.config import settings
from ..models import Distributor, Merchant, Pool


def live() -> bool:
    return not settings.demo_mode


def real_pools():
    """Filter for Pool queries: in live mode only real pools; in demo mode everything."""
    return Pool.is_simulated.is_(False) if live() else true()


def real_merchants():
    return Merchant.is_simulated.is_(False) if live() else true()


def real_distributors():
    return Distributor.is_simulated.is_(False) if live() else true()


def visible(obj) -> bool:
    """In live mode a simulated object (ORM row or cache.MerchantInfo) is invisible."""
    return not (live() and bool(getattr(obj, "is_simulated", False)))


def ops_emails() -> set[str]:
    return {e.strip().lower() for e in (settings.ops_emails or "").split(",") if e.strip()}


def is_ops_email(email: str | None) -> bool:
    return bool(email) and email.strip().lower() in ops_emails()
