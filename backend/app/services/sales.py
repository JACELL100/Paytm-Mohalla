"""Real sales in: Paytm statement upload, voice / manual entry, Paytm webhook -> daily_sales.

- upload:  the statement is authoritative for the days it covers: those days are REPLACED (re-uploading the
           same file is idempotent); raw payments go to `transactions` (payer hashed, never stored in clear)
- voice:   "aaj 4200 ki bikri hui" sets that day's total
- webhook: each successful payment is ADDED to its day
After an upload or entry this shop's forecasts are recomputed (forecast_real: own sales or estimate).
"""

from __future__ import annotations

import hashlib
from datetime import date, datetime, timedelta

from sqlalchemy import delete, insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core import clock
from ..models import DailySale, Forecast, Merchant, Transaction
from ..models_data import SalesUpload
from . import forecast_real, forecasts
from .common import fmt_inr
from .statement_parser import ParseResult

MAX_RAW_TXNS = 20_000


def upload_dict(u: SalesUpload | None) -> dict | None:
    if u is None:
        return None
    return {"id": str(u.id), "source": u.source, "filename": u.filename, "rows": u.rows, "rows_used": u.rows_used,
            "days": u.days, "period_start": u.period_start.isoformat() if u.period_start else None,
            "period_end": u.period_end.isoformat() if u.period_end else None, "total_paise": int(u.total_paise),
            "summary": u.summary or {}, "created_at": clock.iso(u.created_at)}


async def upsert_days(session: AsyncSession, merchant_id, daily: dict[date, dict], mode: str = "replace") -> None:
    """mode=replace sets each day's totals; mode=add adds to them."""
    if not daily:
        return
    existing = {r.day: r for r in (await session.execute(
        select(DailySale).where(DailySale.merchant_id == merchant_id, DailySale.day.in_(list(daily))))).scalars()}
    for d, v in daily.items():
        row = existing.get(d)
        if row is None:
            session.add(DailySale(merchant_id=merchant_id, day=d, amount_paise=int(v["amount_paise"]),
                                  txn_count=int(v.get("txn_count", 1)), unique_payers=int(v.get("unique_payers", 1))))
        elif mode == "add":
            row.amount_paise = int(row.amount_paise) + int(v["amount_paise"])
            row.txn_count = int(row.txn_count) + int(v.get("txn_count", 1))
            row.unique_payers = int(row.unique_payers) + int(v.get("unique_payers", 1))
        else:
            row.amount_paise = int(v["amount_paise"])
            row.txn_count = int(v.get("txn_count", 1))
            row.unique_payers = int(v.get("unique_payers", 1))


async def refresh_forecasts(session: AsyncSession, m: Merchant) -> list[dict]:
    """Recompute this shop's current forecasts from its (new) data. Returns the home-screen summaries."""
    today = clock.today()
    await session.execute(delete(Forecast).where(Forecast.merchant_id == m.id, Forecast.window_end >= today))
    await session.commit()
    forecasts.invalidate(m.id)
    await forecasts.current_forecasts(session, m.id, today)
    return await forecasts.forecast_summaries(session, m, top=3)


async def import_statement(session: AsyncSession, m: Merchant, res: ParseResult, filename: str | None,
                           source: str) -> tuple[SalesUpload, dict]:
    daily = res.daily()
    start, end = min(daily), max(daily)
    await upsert_days(session, m.id, daily, "replace")
    # raw payments: replace the ones an earlier upload stored for the same period (payer_hash "up:...")
    lo = datetime.combine(start, datetime.min.time(), tzinfo=clock.IST)
    hi = datetime.combine(end + timedelta(days=1), datetime.min.time(), tzinfo=clock.IST)
    await session.execute(delete(Transaction).where(Transaction.merchant_id == m.id, Transaction.ts >= lo,
                                                    Transaction.ts < hi, Transaction.payer_hash.like("up:%")))
    txns = res.txns[-MAX_RAW_TXNS:]
    if txns:
        await session.execute(insert(Transaction), [{"merchant_id": m.id, "ts": t.ts, "amount_paise": t.amount_paise,
                                                     "payer_hash": t.payer_hash} for t in txns])
    total = sum(v["amount_paise"] for v in daily.values())
    up = SalesUpload(merchant_id=m.id, source=source, filename=(filename or "")[:200] or None, rows=res.rows_total,
                     rows_used=len(res.txns), days=len(daily), period_start=start, period_end=end, total_paise=total,
                     summary={"format": res.format, "columns": res.columns, "skipped": res.skipped,
                              "avg_daily_paise": int(total / max(len(daily), 1)),
                              "best_day": max(daily, key=lambda d: daily[d]["amount_paise"]).isoformat()},
                     created_at=clock.now())
    session.add(up)
    await session.commit()
    fc = await refresh_forecasts(session, m)
    return up, {"forecasts": fc}


def parse_day(day: str | None) -> date:
    """'today' | 'yesterday' | 'day_before' | ISO date | None (today). Never a future day."""
    today = clock.today()
    if not day or day in ("today", "aaj"):
        return today
    if day in ("yesterday", "kal"):
        return today - timedelta(days=1)
    if day in ("day_before", "parso"):
        return today - timedelta(days=2)
    d = date.fromisoformat(day[:10])
    if d > today:
        raise ValueError("Sales can't be recorded for a future day")
    if d < today - timedelta(days=400):
        raise ValueError("That day is too far back")
    return d


async def record_entry(session: AsyncSession, m: Merchant, amount_paise: int, day: date,
                       source: str = "voice") -> dict:
    """Set one day's total sales (voice or manual entry) and refresh forecasts."""
    if amount_paise <= 0 or amount_paise > 1_00_00_000_00:
        raise ValueError("Amount must be between ₹1 and ₹1 crore")
    await upsert_days(session, m.id, {day: {"amount_paise": amount_paise, "txn_count": 1, "unique_payers": 1}})
    session.add(SalesUpload(merchant_id=m.id, source=source, rows=1, rows_used=1, days=1, period_start=day,
                            period_end=day, total_paise=amount_paise, summary={}, created_at=clock.now()))
    await session.commit()
    fc = await refresh_forecasts(session, m)
    days, vals = await forecasts.sales_series(session, m.id)
    basis, n = forecast_real.basis_of(days, vals, clock.today())
    return {"day": day.isoformat(), "amount_paise": amount_paise, "basis": basis, "days_of_sales": n,
            "days_needed": max(0, forecast_real.data_settings.sales_min_days_for_own_forecast - n),
            "forecasts": fc}


def entry_reply(r: dict, lang: str) -> str:
    d = date.fromisoformat(r["day"])
    today = clock.today()
    when_hi = "आज" if d == today else "कल" if d == today - timedelta(days=1) else d.strftime("%d %b")
    when_en = "today" if d == today else "yesterday" if d == today - timedelta(days=1) else d.strftime("%d %b")
    amt = fmt_inr(r["amount_paise"])
    if lang == "hi":
        tail = ("अब अनुमान आपकी बिक्री पर बनेगा।" if r["basis"] == "your_sales"
                else f"{r['days_needed']} दिन और लिखिए, फिर अनुमान आपकी अपनी बिक्री पर बनेगा।")
        return f"ठीक है, {when_hi} की बिक्री {amt} लिख ली। {tail}"
    tail = ("Forecasts now use your own sales." if r["basis"] == "your_sales"
            else f"{r['days_needed']} more days and forecasts will use your own sales.")
    return f"Done, recorded {amt} of sales for {when_en}. {tail}"


async def add_payment(session: AsyncSession, merchant_id, ts: datetime, amount_paise: int, payer: str | None) -> None:
    """One successful payment from the webhook: add it to its day (forecasts refresh on the next cycle)."""
    d = ts.astimezone(clock.IST).date()
    await upsert_days(session, merchant_id, {d: {"amount_paise": amount_paise, "txn_count": 1, "unique_payers": 1}},
                      "add")
    session.add(Transaction(merchant_id=merchant_id, ts=ts, amount_paise=amount_paise,
                            payer_hash="pg:" + hashlib.sha1((payer or "").encode()).hexdigest()[:24]))
    forecasts.invalidate(merchant_id)


async def sales_overview(session: AsyncSession, m: Merchant, n_days: int = 60) -> dict:
    today = clock.today()
    lo = today - timedelta(days=n_days)
    rows = (await session.execute(select(DailySale.day, DailySale.amount_paise, DailySale.txn_count)
                                  .where(DailySale.merchant_id == m.id, DailySale.day >= lo, DailySale.day <= today)
                                  .order_by(DailySale.day))).all()
    ups = (await session.execute(select(SalesUpload).where(SalesUpload.merchant_id == m.id)
                                 .order_by(SalesUpload.created_at.desc()).limit(5))).scalars().all()
    days, vals = await forecasts.sales_series(session, m.id)
    basis, n = forecast_real.basis_of(days, vals, today)
    amounts = [int(r[1]) for r in rows]
    last7 = [int(r[1]) for r in rows if r[0] >= today - timedelta(days=7)]
    files = [u for u in ups if u.source.startswith(("paytm_", "sample_"))]
    return {
        "days": [{"day": r[0].isoformat(), "amount_paise": int(r[1]), "txn_count": int(r[2])} for r in rows],
        "total_paise": sum(amounts), "avg_daily_paise": int(sum(amounts) / len(amounts)) if amounts else 0,
        "last7_avg_paise": int(sum(last7) / len(last7)) if last7 else 0,
        "basis": basis, "days_of_sales": n,
        "days_needed": max(0, forecast_real.data_settings.sales_min_days_for_own_forecast - n),
        "last_upload": upload_dict(files[0] if files else None),
        "recent": [upload_dict(u) for u in ups],
        "is_demo_shop": bool(m.is_demo),
    }
