"""Supply Risk Engine: scoring rules, feed parsing, and the warnings a distributor sees about what they supply.
No network: feeds are parsed from a canned RSS string and the order-path checks use demo scenarios."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from app.services import supply_risk as sr

from .conftest import D, M, O
from .test_api import cola


@pytest.fixture(autouse=True)
async def _no_scenarios(client):
    yield
    await client.delete("/ops/supply-risk/scenarios", headers=O)


# ------------------------------------------------------------------ rules
@pytest.mark.parametrize("title,lo,hi", [
    ("Fighting near Black Sea ports halts sunflower-oil cargo", 0.85, 1.0),
    ("Government imposes export ban on non-basmati rice", 0.85, 1.0),
    ("Edible oil prices surge ahead of Diwali", 0.55, 0.65),
    ("India's vegetable oil imports surge 13% as palm demand grows", 0.0, 0.2),  # more imports = more supply
    ("Rice export ban unlikely, says industry body", 0.0, 0.3),  # negated
    ("Sugar prices ease after record crop", 0.0, 0.2),  # easing
    ("Tea board announces new marketing campaign", 0.1, 0.2),  # neutral
])
def test_headline_severity(title, lo, hi):
    assert lo <= sr.headline_severity(title) <= hi


def test_market_and_rain_severity():
    assert sr.market_severity(2, 1) == 0  # noise
    assert sr.market_severity(24, 0) == 1  # +24% in a month is the top
    assert 0.4 < sr.market_severity(0, 8) < 0.6  # a sharp weekly jump counts too
    assert sr.market_severity(1.5, 0, sens=4.0) > 0  # the rupee moves less, so it is scaled up
    assert sr.rain_severity(10) == 0 and sr.rain_severity(70) == 0.6 and sr.rain_severity(130) == 0.9


def test_news_score_counts_one_story_once():
    one = sr.news_score([0.9])
    ten = sr.news_score([0.9] * 10)
    assert 0.6 < one < ten <= 0.9  # corroboration helps, but ten copies of a story are not ten stories


RSS = """<?xml version="1.0"?><rss><channel>
<item><title>Truckers strike paralyses Bhiwandi warehouses - Mumbai Daily</title><link>https://x/1</link>
  <pubDate>{d1}</pubDate><source url="https://x">Mumbai Daily</source></item>
<item><title>Chess championship begins in Pune - Sports</title><link>https://x/2</link>
  <pubDate>{d1}</pubDate><source url="https://x">Sports</source></item>
<item><title>Truckers strike paralyses Bhiwandi warehouses - Mumbai Daily</title><link>https://x/3</link>
  <pubDate>{d1}</pubDate><source url="https://x">Mumbai Daily</source></item>
</channel></rss>"""


def test_parse_rss_filters_and_dedupes():
    now = datetime.now(timezone.utc)
    xml = RSS.format(d1=(now - timedelta(hours=3)).strftime("%a, %d %b %Y %H:%M:%S GMT"))
    rows = sr.parse_rss(xml, "transport", now)
    assert len(rows) == 1  # off-topic dropped by the driver's `must` filter, duplicate title dropped
    r = rows[0]
    assert r["title"] == "Truckers strike paralyses Bhiwandi warehouses" and r["source"] == "Mumbai Daily"
    assert r["severity"] >= 0.85 and r["kind"] == "news" and r["key"].startswith("n:")


# ------------------------------------------------------------------ API + order path
async def test_scenario_flags_products_with_reasons(client):
    r = await client.post("/ops/supply-risk/scenarios/black_sea_war", headers=O)
    assert r.status_code == 200, r.text
    body = r.json()
    assert {"status", "drivers", "products", "scenarios"} <= set(body)
    assert next(s for s in body["scenarios"] if s["key"] == "black_sea_war")["active"]

    oil = (await client.get("/supply-risk/sunflower_oil_1l", headers=D)).json()["risk"]
    assert oil["level"] == "high" and oil["delay_days"] >= 3
    assert oil["simulated"] is True and all(e["simulated"] for e in oil["evidence"])
    assert "Sunflower Oil 1L" in oil["reason_en"] and "सूरजमुखी तेल" in oil["reason_hi"]
    assert oil["drivers"][0]["key"] in ("edible_oil", "shipping_routes")

    salt = (await client.get("/supply-risk/salt_1kg", headers=D)).json()["risk"]
    assert salt["level"] == "low" and salt["delay_days"] == 0  # not exposed to Black Sea shipping

    # the distributor list puts the riskiest products first
    products = (await client.get("/supply-risk?all=true", headers=D)).json()["products"]
    assert products[0]["risk"]["level"] == "high"
    assert products[-1]["risk"]["level"] == "low"


async def test_distributor_sees_risk_on_its_pools_shops_do_not(client):
    await client.post("/ops/supply-risk/scenarios/sugar_crunch", headers=O)
    p = await cola(client)
    # the shop's pool card and order carry no supply warning: the engine is a distributor tool
    assert p["supply_risk"] is None
    a = (await client.post(f"/pools/{p['id']}/commit", headers=M, json={"cases": 4, "use_credit": True})).json()
    assert "supply_risk" not in a and "Supply alert" not in a["summary_en"]
    r = await client.post(f"/actions/{a['id']}/confirm", headers=M)
    assert r.status_code == 200, r.text

    body = (await client.get("/supply-risk?all=true", headers=D)).json()
    mine = next((x for x in body["my_pools"] if x["pool_id"] == p["id"]), None)
    assert mine is not None and mine["risk"]["level"] in ("medium", "high")  # flagged on the distributor screen
    assert mine["risk"]["simulated"] is True
    orders = (await client.get("/d/orders", headers=D)).json()
    assert all(o["pool"]["supply_risk"] is None or "level" in o["pool"]["supply_risk"] for o in orders)


async def test_clearing_scenarios_removes_warning(client):
    await client.post("/ops/supply-risk/scenarios/sugar_crunch", headers=O)
    await client.delete("/ops/supply-risk/scenarios", headers=O)
    body = (await client.get("/supply-risk?all=true", headers=D)).json()
    assert not any(x["risk"]["simulated"] for x in body["my_pools"])
    cola_risk = next(x["risk"] for x in body["products"] if x["sku"]["name"] == "Cola 2L")
    assert not cola_risk["simulated"]


async def test_supply_risk_is_for_distributors_and_ops(client):
    assert (await client.get("/supply-risk", headers=M)).status_code == 403
    assert (await client.get("/supply-risk", headers=D)).status_code == 200
    assert (await client.get("/supply-risk", headers=O)).status_code == 200


async def test_scenarios_are_ops_only(client):
    assert (await client.post("/ops/supply-risk/scenarios/black_sea_war", headers=M)).status_code == 403
    assert (await client.post("/ops/supply-risk/scenarios/nope", headers=O)).status_code == 404
