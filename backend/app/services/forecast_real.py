"""Forecasts from real data.

basis = "your_sales"  the shop has >= SALES_MIN_DAYS_FOR_OWN_FORECAST days of sales in the last 120 days:
                      its own history (weekday rhythm, level, spread; with >= 28 days the full seasonal model in
                      ml/forecast_simple.py) x the festival calendar x the live Open-Meteo 16-day forecast for the
                      shop's location (rain / heat effects per category; climatology beyond 16 days)
basis = "estimate"    less history: median daily sales of similar shops (same category, nearby first),
                      blended with whatever the shop has, labelled as an estimate.

Reasons say what the number is based on, in Hindi and English.
"""

from __future__ import annotations

import logging
import time as _time
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta

import httpx
import numpy as np
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core import clock
from ..core.config_data import data_settings
from ..models import DailySale, Merchant
from .common import fmt_inr
from ml import catalog  # noqa: E402  (mlpath set up by .common)
from ml import forecast_simple as fs  # noqa: E402
from ml.festivals import CATEGORIES, total_multipliers  # noqa: E402
from ml.sources.fetch_weather import weather as archive_weather  # noqa: E402

log = logging.getLogger("mohalla.forecast_real")
RECENT_DAYS = 120
OPEN_METEO = "https://api.open-meteo.com/v1/forecast"
MODEL_OWN = "your-sales-v1"
MODEL_EST = "neighbourhood-estimate-v1"


# ------------------------------------------------------------------ live weather (Open-Meteo, no key)
_wx_cache: dict[tuple[float, float], tuple[float, dict[date, tuple[float, float]]]] = {}


async def live_weather(lat: float, lng: float) -> dict[date, tuple[float, float]]:
    """{day: (rain_mm, tmax_c)} for today .. +15 at the shop (cached ~1 h per ~1 km cell). {} when offline."""
    if not data_settings.weather_live:
        return {}
    key = (round(lat or 19.11, 2), round(lng or 72.88, 2))
    hit = _wx_cache.get(key)
    if hit and _time.monotonic() - hit[0] < data_settings.weather_cache_seconds:
        return hit[1]
    out: dict[date, tuple[float, float]] = {}
    try:
        async with httpx.AsyncClient(timeout=4) as c:
            r = await c.get(OPEN_METEO, params={"latitude": key[0], "longitude": key[1], "forecast_days": 16,
                                                "daily": "precipitation_sum,temperature_2m_max",
                                                "timezone": "Asia/Kolkata"})
            r.raise_for_status()
            d = r.json()["daily"]
        for t, p, tx in zip(d["time"], d["precipitation_sum"], d["temperature_2m_max"]):
            if p is not None and tx is not None:
                out[date.fromisoformat(t)] = (float(p), float(tx))
    except Exception as e:  # noqa: BLE001 - weather is a nice-to-have; climatology takes over
        log.warning("Open-Meteo forecast failed: %s", e)
        if hit:
            return hit[1]
    _wx_cache[key] = (_time.monotonic(), out)
    if len(_wx_cache) > 500:
        _wx_cache.clear()
    return out


def wx_multiplier(category: str, rain: float, tmax: float) -> float:
    """Same rules as ml.festivals.weather_multiplier, for explicit values."""
    m = 1.0
    if rain > 10 and category in ("tea_coffee", "snacks"):
        m *= 1.25 if category == "tea_coffee" else 1.15
    if tmax > 33:
        if category == "cold_drinks":
            m *= 1 + 0.07 * min(tmax - 33, 5)
        elif category == "dairy":
            m *= 1.05
    return m


def wx_footfall(rain: float) -> float:
    return 0.8 if rain > 30 else 0.92 if rain > 10 else 1.0


# ------------------------------------------------------------------ the forecast object
@dataclass
class RealShopForecast(fs.ShopForecast):
    basis: str = "estimate"  # your_sales | estimate
    basis_days: int = 0  # days of the shop's own sales used
    live_wx: dict = field(default_factory=dict)  # date -> (rain_mm, tmax_c) from the live forecast
    peer_shops: int = 0

    def weather_on(self, d: date) -> tuple[float, float, str]:
        if d in self.live_wx:
            r, t = self.live_wx[d]
            return r, t, "live"
        r, t, src = archive_weather(d)
        return r, t, src

    def category_factor(self, category: str, d: date) -> float:
        rain, tmax, _ = self.weather_on(d)
        return self.festival_factor(category, d) * wx_multiplier(category, rain, tmax) * wx_footfall(rain)


def _from(sf: fs.ShopForecast, **kw) -> RealShopForecast:
    return RealShopForecast(sf.today, sf.days, sf.base, sf.q10, sf.q90, sf.shop_adj, sf.observed_uplift, **kw)


def own_days(days: list[date], values, today: date) -> list[tuple[date, float]]:
    lo = today - timedelta(days=RECENT_DAYS)
    return [(d, float(v)) for d, v in zip(days, values) if lo <= d <= today and v > 0]  # today: a voice entry


def basis_of(days: list[date], values, today: date) -> tuple[str, int]:
    n = len(own_days(days, values, today))
    return ("your_sales" if n >= data_settings.sales_min_days_for_own_forecast else "estimate"), n


def _weekday_profile(hd: list[date], a: np.ndarray, shrink: float = 3.0) -> np.ndarray:
    wd = np.array([d.weekday() for d in hd])
    overall = a.mean()
    prof = np.ones(7)
    for w in range(7):
        sel = a[wd == w]
        if len(sel) and overall > 0:
            prof[w] = 1 + (sel.mean() / overall - 1) * len(sel) / (len(sel) + shrink)
    return prof / prof.mean()


def short_history(hist: list[tuple[date, float]], mix: dict[str, float], today: date, horizon: int) -> fs.ShopForecast:
    """14-27 days: festival/weather-deflated level x a shrunk weekday profile, empirical spread."""
    hd = [d for d, _ in hist]
    hv = np.array([v for _, v in hist])
    F = total_multipliers(mix, hd) if mix else np.ones(len(hd))
    a = hv / np.where(F > 0, F, 1.0)
    prof = _weekday_profile(hd, a) if len(hd) >= 21 else np.ones(7)
    wd = np.array([d.weekday() for d in hd])
    deweek = a / prof[wd]
    level = float(np.median(deweek[-28:]))
    r = deweek / level if level > 0 else np.ones(len(deweek))
    q10 = float(np.clip(np.quantile(r, 0.1), 0.55, 0.95))
    q90 = float(np.clip(np.quantile(r, 0.9), 1.05, 1.6))
    fut = [today + timedelta(days=i) for i in range(horizon)]
    return fs.ShopForecast(today, fut, np.array([level * prof[d.weekday()] for d in fut]), q10, q90, {}, {})


async def peer_level(session: AsyncSession, m: Merchant, today: date) -> tuple[float, int]:
    """Median of similar shops' average daily sales over the last 30 days (nearby first). (paise, n_shops)"""
    lo = today - timedelta(days=30)
    q = (select(DailySale.merchant_id, func.avg(DailySale.amount_paise), Merchant.h3_r7)
         .join(Merchant, Merchant.id == DailySale.merchant_id)
         .where(Merchant.category == m.category, Merchant.id != m.id, DailySale.day >= lo, DailySale.day < today,
                DailySale.amount_paise > 0)
         .group_by(DailySale.merchant_id, Merchant.h3_r7).having(func.count() >= 7))
    rows = (await session.execute(q)).all()
    near = [float(r[1]) for r in rows if r[2] == m.h3_r7]
    pick = near if len(near) >= 3 else [float(r[1]) for r in rows]
    if pick:
        return float(np.median(pick)), len(pick)
    return float(catalog.SHOP_TYPES.get(m.category, catalog.SHOP_TYPES["kirana"])["median"] * 100), 0


async def shop_forecast(session: AsyncSession, m: Merchant, days: list[date], values, mix: dict[str, float],
                        today: date, horizon: int = fs.HORIZON) -> RealShopForecast:
    hist = own_days(days, values, today)
    basis, n = basis_of(days, values, today)
    fut_end = today + timedelta(days=horizon)
    real_today = datetime.now(clock.IST).date()
    wx = (await live_weather(m.lat, m.lng)
          if today <= real_today + timedelta(days=15) and fut_end >= real_today else {})
    if basis == "your_sales":
        # >= 6 months: the full seasonal model on ALL history (a year back lets it learn this shop's festival
        # bumps; its spread estimate needs ~120 days). Shorter: level x weekday profile from recent days.
        long_hist = sum(1 for d, v in zip(days, values) if d < today and v > 0) >= 180
        sf = fs.forecast_shop(list(days), np.asarray(values, dtype=float), mix, today, horizon) \
            if long_hist else short_history(hist, mix, today, horizon)
        return _from(sf, basis=basis, basis_days=n, live_wx=wx)
    level, peers = await peer_level(session, m, today)
    if hist:  # blend in the shop's own few days
        w = len(hist) / data_settings.sales_min_days_for_own_forecast
        level = w * float(np.mean([v for _, v in hist])) + (1 - w) * level
    prof = catalog.WEEKDAY.get(m.category, catalog.WEEKDAY["default"])
    fut = [today + timedelta(days=i) for i in range(horizon)]
    base = np.array([level * prof[d.weekday()] / float(np.mean(prof)) for d in fut])
    return RealShopForecast(today, fut, base, 0.7, 1.35, {}, {}, basis=basis, basis_days=n, live_wx=wx,
                            peer_shops=peers)


# ------------------------------------------------------------------ reasons
def _day_label(d: date, today: date) -> tuple[str, str]:
    if d == today:
        return "आज", "today"
    if d == today + timedelta(days=1):
        return "कल", "tomorrow"
    return d.strftime("%d %b").lstrip("0"), d.strftime("%d %b").lstrip("0")


def weather_note(sf: RealShopForecast, category: str, start: date, end: date) -> tuple[str, str, str | None]:
    """(hi phrase, en phrase, kind) for the most relevant live-forecast day in the window."""
    if not sf.live_wx:
        return "", "", None
    days = [d for d in fs._days(start, end) if d in sf.live_wx]
    rainy = [d for d in days if sf.live_wx[d][0] > 10]
    hot = [d for d in days if sf.live_wx[d][1] > 33]
    if rainy and (category in ("tea_coffee", "snacks") or not hot):
        hi, en = _day_label(rainy[0], sf.today)
        return f"और {hi} की बारिश के अनुमान", f"and the rain forecast for {en}", "rain"
    if hot and category in ("cold_drinks", "dairy"):
        hi, en = _day_label(hot[0], sf.today)
        return f"और {hi} की गर्मी ({sf.live_wx[hot[0]][1]:.0f}°C) के अनुमान", \
            f"and the heat forecast for {en} ({sf.live_wx[hot[0]][1]:.0f}°C)", "heat"
    return "और मौसम के अनुमान", "and the weather forecast", "normal"


def category_window(sf: fs.ShopForecast, mix: dict[str, float], category: str, start: date, end: date) -> dict:
    """fs.category_window plus `basis` and a reason that names the real basis."""
    w = fs.category_window(sf, mix, category, start, end)
    if not isinstance(sf, RealShopForecast):
        return w
    n = (end - start).days + 1
    meta = CATEGORIES.get(category, {"en": category, "hi": category})
    daily = fmt_inr(w["p50"] / n)
    reason = dict(w["reason"])
    fest_hi = fest_en = ""
    if reason.get("event"):
        fest_hi = f" {reason['event_hi']} की वजह से {meta['hi']} की मांग लगभग {w['uplift']:.1f} गुना रहेगी।"
        fest_en = f" {reason['event']} should lift {meta['en'].lower()} to about {w['uplift']:.1f}x."
    wx_hi, wx_en, wx_kind = weather_note(sf, category, start, end)
    if sf.basis == "your_sales":
        span = min(sf.basis_days, 90)
        hi = (f"आपकी पिछले {span} दिन की बिक्री {wx_hi} पर: इस हफ़्ते रोज़ लगभग {daily} की {meta['hi']} बिकेगी।"
              .replace("  ", " ") + fest_hi)
        en = (f"Based on your last {span} days of sales {wx_en}: about {daily} a day of "
              f"{meta['en'].lower()} this week.".replace("  ", " ").replace(" :", ":") + fest_en)
    else:
        hi = (f"अनुमान: आपके इलाके की ऐसी ही दुकानों की बिक्री {wx_hi} के आधार पर रोज़ लगभग {daily} की "
              f"{meta['hi']}।".replace("  ", " ") + fest_hi +
              " अपनी Paytm स्टेटमेंट अपलोड करें, तो अनुमान आपकी बिक्री पर बनेगा।")
        en = (f"Estimate from similar shops near you {wx_en}: about {daily} a day of {meta['en'].lower()}."
              .replace("  ", " ") + fest_en + " Upload your Paytm statement for a forecast from your own sales.")
    reason.update({"explanation_hi": hi.replace(" :", ":"), "explanation_en": en, "basis": sf.basis,
                   "basis_days": sf.basis_days, "weather": wx_kind,
                   "weather_source": "Open-Meteo forecast" if sf.live_wx else "climatology"})
    w["reason"] = reason
    w["model"] = MODEL_OWN if sf.basis == "your_sales" else MODEL_EST
    return w


def default_mix(shop_category: str | None) -> dict[str, float]:
    mix = dict(catalog.SHOP_TYPES.get(shop_category or "kirana", catalog.SHOP_TYPES["kirana"])["mix"])
    tot = sum(mix.values())
    return {k: v / tot for k, v in mix.items()}


def basis_label(reason: dict | None, n_days: int) -> str:
    b = (reason or {}).get("basis")
    if b in ("your_sales", "estimate"):
        return b
    return "your_sales" if n_days >= data_settings.sales_min_days_for_own_forecast else "estimate"
