"""Live mode (DEMO_MODE=false): real clock, no seeded activity, real onboarding, schemes, start a pool, and a brand
new shop joining with Pool Credit through delivery. Supabase auth is faked (token "sb:<email>")."""

from __future__ import annotations

import uuid
from datetime import timedelta

import pytest
import pytest_asyncio
from sqlalchemy import delete, select

from app.chain import wallets
from app.core import auth, clock
from app.core.config import settings
from app.core.config_data import data_settings
from app.core.db import SessionLocal
from app.models import (Distributor, Forecast, Merchant, MerchantContact, Nudge, Pool, PoolInvite, Profile, Scheme,
                        TrustScore)
from app.services import cache, trust

from .conftest import O

MAROL = (19.1136, 72.8817)
OPS_EMAIL = "boss@paytm.test"


def sb(email: str) -> dict:
    return {"Authorization": f"Bearer sb:{email}"}


async def _fake_user(token: str) -> dict:
    email = token.split(":", 1)[1]
    return {"id": str(uuid.uuid5(uuid.NAMESPACE_DNS, email)), "email": email, "user_metadata": {}}


async def _cleanup() -> None:
    """Remove every real (non-seeded) row the live tests created, so the demo tests see the pristine sandbox."""
    async with SessionLocal() as s:
        mids = [r[0] for r in (await s.execute(select(Merchant.id).where(Merchant.is_simulated.is_(False)))).all()]
        dids = [r[0] for r in (await s.execute(select(Distributor.id).where(Distributor.is_simulated.is_(False)))).all()]
        await s.execute(delete(Profile).where(Profile.dev_token.is_(None)))
        if mids:
            for t in (MerchantContact, Forecast, Nudge, PoolInvite, TrustScore):
                await s.execute(delete(t).where(t.merchant_id.in_(mids)))
        if dids:
            pids = [r[0] for r in (await s.execute(select(Pool.id).where(Pool.distributor_id.in_(dids)))).all()]
            if pids:
                from app.models import ChainTx, Delivery, Loan, PendingAction, PoolCommitment

                for t in (Delivery, PoolCommitment, PoolInvite):
                    await s.execute(delete(t).where(t.pool_id.in_(pids)))
                await s.execute(delete(Loan).where(Loan.pool_id.in_(pids)))
                await s.execute(delete(Nudge).where(Nudge.pool_id.in_(pids)))
                await s.execute(delete(PendingAction).where(PendingAction.merchant_id.in_(mids or [uuid.uuid4()])))
                await s.execute(delete(Pool).where(Pool.id.in_(pids)))
                await s.execute(delete(ChainTx))
            await s.execute(delete(Scheme).where(Scheme.distributor_id.in_(dids)))
            await s.execute(delete(Distributor).where(Distributor.id.in_(dids)))
        if mids:
            from app.models import Inventory
            from app.models_delivery import DeliveryVoucher, MerchantIdentity

            await s.execute(delete(Inventory).where(Inventory.merchant_id.in_(mids)))
            await s.execute(delete(DeliveryVoucher).where(DeliveryVoucher.merchant_id.in_(mids)))
            await s.execute(delete(MerchantIdentity).where(MerchantIdentity.merchant_id.in_(mids)))
            await s.execute(delete(Merchant).where(Merchant.id.in_(mids)))
        await s.commit()
    cache.invalidate_all()
    trust.clear_cache()


@pytest_asyncio.fixture
async def live(client, monkeypatch):
    for k, v in {"demo_mode": False, "auth_mode": "supabase", "supabase_url": "http://supabase.invalid",
                 "ops_emails": f" {OPS_EMAIL.upper()} , other@x.test", "min_pool_shops": 2, "nominatim_url": ""}.items():
        monkeypatch.setattr(settings, k, v)
    monkeypatch.setattr(data_settings, "weather_live", False)
    monkeypatch.setattr(auth, "_supabase_user", _fake_user)
    cache.invalidate_all()
    yield client
    monkeypatch.undo()
    await _cleanup()


async def _shop(c, email: str, name: str, lat: float, lng: float, phone: str | None = None) -> dict:
    r = await c.post("/onboarding/merchant", headers=sb(email), json={
        "shop_name": name, "owner_name": "Asha Patil", "category": "kirana", "lang": "hi", "lat": lat, "lng": lng,
        "area_name": "Marol", "phone": phone, "consent": bool(phone)})
    assert r.status_code == 200, r.text
    return r.json()


async def _distributor(c, email: str = "dist@x.test") -> dict:
    r = await c.post("/onboarding/distributor", headers=sb(email), json={
        "company_name": "TEST Sai Traders", "phone": "98200 11111", "center": {"lat": MAROL[0], "lng": MAROL[1]},
        "radius_km": 3, "categories": ["cold_drinks", "snacks"]})
    assert r.status_code == 200, r.text
    return r.json()


async def _cola_scheme(c, email: str = "dist@x.test") -> dict:
    cat = (await c.get("/d/catalogue", headers=sb(email))).json()
    cola = next(s for s in cat if s["name"] == "Cola 2L")
    assert cola["name_hi"]
    today = clock.today()
    r = await c.post("/d/schemes", headers=sb(email), json={
        "sku_id": cola["id"], "case_price_paise": 88_000, "slabs": [{"min_cases": 8, "disc_bps": 600},
                                                                   {"min_cases": 4, "disc_bps": 300}],
        "valid_from": today.isoformat(), "valid_to": (today + timedelta(days=30)).isoformat()})
    assert r.status_code == 200, r.text
    return r.json()


async def test_live_auth_and_demo_routes(live):
    c = live
    h = (await c.get("/health")).json()
    assert h["demo_mode"] is False and h["min_pool_shops"] == 2
    assert (await c.get("/me", headers=O)).status_code == 401  # dev tokens rejected
    assert (await c.get("/demo/accounts")).json() == []
    st = (await c.get("/demo/state")).json()
    assert st["demo_mode"] is False and st["clock_offset_minutes"] == 0
    assert abs((clock.now() - clock.datetime.now(clock.IST)).total_seconds()) < 5  # real clock
    for path in ("/demo/clock", "/demo/run-pool-engine", "/demo/reset", "/demo/pools/x/simulate-joins"):
        assert (await c.post(path, headers=sb(OPS_EMAIL), json={"advance_minutes": 5})).status_code == 404, path

    # OPS_EMAILS users become ops automatically; nobody else can pick ops
    me = (await c.get("/me", headers=sb(OPS_EMAIL.title()))).json()
    assert me["profile"]["role"] == "ops"
    assert (await c.get("/onboarding/options", headers=sb(OPS_EMAIL))).json()["ops_allowed"] is True
    opts = (await c.get("/onboarding/options", headers=sb("judge@x.test"))).json()
    assert opts["ops_allowed"] is False and opts["demo_mode"] is False and opts["min_pool_shops"] == 2
    assert {x["id"] for x in opts["shop_categories"]} >= {"kirana", "pharmacy"}
    assert (await c.post("/onboarding", headers=sb("judge@x.test"), json={"role": "ops"})).status_code == 403
    assert (await c.post("/onboarding", headers=sb("judge@x.test"), json={"role": "merchant"})).status_code == 409
    assert (await c.get("/onboarding/shops", headers=sb("judge@x.test"))).json() == []


async def test_live_hides_the_sandbox(live):
    c, ops = live, sb(OPS_EMAIL)
    k = (await c.get("/ops/kpis", headers=ops)).json()
    assert k["merchants"] == 0 and k["active_pools"] == 0 and k["pooled_gmv_paise"] == 0 and k["avg_trust"] == 0
    assert k["simulated"] is False
    assert (await c.get("/ops/hexes", headers=ops)).json() == []
    assert (await c.get("/ops/pools", headers=ops)).json() == []
    assert (await c.get("/ops/txs", headers=ops)).json() == []
    assert (await c.get("/calls/contacts", headers=ops)).json() == []
    assert (await c.get("/d/orders", headers=ops)).json() == []
    assert (await c.get("/d/schemes", headers=ops)).json() == []

    await _shop(c, "a@x.test", "TEST Asha Kirana", *MAROL)
    home = (await c.get("/m/home", headers=sb("a@x.test"))).json()
    assert home["invites"] == [] and home["active_pools"] == [] and [n["kind"] for n in home["nudges"]] == ["trust"]
    assert home["trust"]["band"] == "Building" and home["wallet"]["balance_paise"] == 0
    assert (await c.get("/pools?scope=all", headers=sb("a@x.test"))).json() == []
    async with SessionLocal() as s:
        sim = (await s.execute(select(Pool.id).where(Pool.is_simulated.is_(True)))).scalars().first()
    assert sim is not None
    assert (await c.get(f"/pools/{sim}", headers=sb("a@x.test"))).status_code == 404
    k = (await c.get("/ops/kpis", headers=ops)).json()
    assert k["merchants"] == 1


async def test_onboarding_wallets_and_coverage(live):
    c = live
    async with SessionLocal() as s:
        top = max(r[0] for r in (await s.execute(select(Merchant.wallet_index))).all())
        dtop = max(r[0] for r in (await s.execute(select(Distributor.wallet_index))).all())
    a = await _shop(c, "a@x.test", "TEST Asha Kirana", *MAROL, phone="98765 43210")
    b = await _shop(c, "b@x.test", "TEST Bala Store", MAROL[0] + 0.002, MAROL[1] + 0.001)
    async with SessionLocal() as s:
        ma = await s.get(Merchant, uuid.UUID(a["merchant"]["id"]))
        mb = await s.get(Merchant, uuid.UUID(b["merchant"]["id"]))
        contact = await s.get(MerchantContact, ma.id)
    assert (ma.wallet_index, mb.wallet_index) == (top + 1, top + 2) and mb.wallet_index < 10_000
    assert ma.wallet_address == wallets.address(ma.wallet_index) and not ma.is_simulated
    assert ma.h3_r7 and ma.h3_r8 and ma.area_name == "Marol" and ma.wallet_balance_paise == 0
    assert contact.phone == "+919876543210" and contact.call_consent_at is not None
    assert a["profile"]["role"] == "merchant" and a["merchant"]["is_simulated"] is False

    # editing re-uses the same shop; a bad category / phone is a 422
    again = await _shop(c, "a@x.test", "TEST Asha Kirana & Sons", *MAROL)
    assert again["merchant"]["id"] == a["merchant"]["id"] and again["merchant"]["name"].endswith("Sons")
    bad = await c.post("/onboarding/merchant", headers=sb("c@x.test"), json={
        "shop_name": "X shop", "owner_name": "X Y", "category": "casino", "lat": 19.1, "lng": 72.8})
    assert bad.status_code == 422
    bad = await c.post("/onboarding/merchant", headers=sb("c@x.test"), json={
        "shop_name": "X shop", "owner_name": "X Y", "category": "kirana", "lat": 19.1, "lng": 72.8, "phone": "12"})
    assert bad.status_code == 422

    geo = (await c.get(f"/geo/reverse?lat={MAROL[0]}&lng={MAROL[1]}", headers=sb("c@x.test"))).json()
    assert geo["source"] == "none" and geo["area_name"] is None and geo["h3_r7"] == ma.h3_r7  # OSM off: graceful
    cells = (await c.get(f"/geo/cells?lat={MAROL[0]}&lng={MAROL[1]}&radius_km=3", headers=sb("c@x.test"))).json()
    assert ma.h3_r7 in {x["h3"] for x in cells} and len(cells) >= 3
    assert next(x for x in cells if x["h3"] == ma.h3_r7)["merchants"] == 2

    d = await _distributor(c)
    assert d["profile"]["role"] == "distributor" and ma.h3_r7 in d["distributor"]["coverage_h3"]
    async with SessionLocal() as s:
        dist = await s.get(Distributor, uuid.UUID(d["distributor"]["id"]))
    assert dist.wallet_index == dtop + 1 and dist.wallet_address == wallets.address(dist.wallet_index)
    assert dist.phone == "+919820011111" and not dist.is_simulated
    prof = (await c.get("/d/profile", headers=sb("dist@x.test"))).json()
    assert any(x["merchants"] == 2 for x in prof["coverage"])
    # a merchant account can't become a distributor
    assert (await c.post("/onboarding/distributor", headers=sb("a@x.test"),
                         json={"company_name": "Nope", "coverage_h3": [ma.h3_r7]})).status_code == 409
    w = "0x" + "ab" * 20
    p = (await c.patch("/d/profile", headers=sb("dist@x.test"), json={"wallet_address": w,
                                                                   "coverage_h3": [ma.h3_r8]})).json()
    assert p["distributor"]["wallet_address"].lower() == w and p["distributor"]["coverage_h3"] == [ma.h3_r7]


async def test_schemes_crud(live):
    c = live
    await _distributor(c)
    s = await _cola_scheme(c)
    assert [x["min_cases"] for x in s["slabs"]] == [4, 8] and s["active"] and s["case_price_paise"] == 88_000
    assert s["open_pool"] is None and s["pools_started"] == 0
    r = await c.patch(f"/d/schemes/{s['id']}", headers=sb("dist@x.test"),
                      json={"slabs": [{"min_cases": 10, "disc_bps": 500}]})
    assert r.status_code == 200 and r.json()["slabs"] == [{"min_cases": 10, "disc_bps": 500}]
    assert (await c.patch(f"/d/schemes/{s['id']}", headers=sb("dist@x.test"),
                          json={"slabs": [{"min_cases": 10, "disc_bps": 9000}]})).status_code == 422
    assert len((await c.get("/d/schemes", headers=sb("dist@x.test"))).json()) == 1
    # another distributor can't touch it
    await _distributor(c, "dist2@x.test")
    assert (await c.delete(f"/d/schemes/{s['id']}", headers=sb("dist2@x.test"))).status_code == 404
    assert (await c.get("/d/schemes", headers=sb("dist2@x.test"))).json() == []
    assert (await c.delete(f"/d/schemes/{s['id']}", headers=sb("dist@x.test"))).json() == {"ok": True}
    assert (await c.get("/d/schemes", headers=sb("dist@x.test"))).json() == []


async def test_start_pool_credit_and_delivery_end_to_end(live, monkeypatch):
    c = live
    a = await _shop(c, "a@x.test", "TEST Asha Kirana", *MAROL)
    await _shop(c, "b@x.test", "TEST Bala Store", MAROL[0] + 0.002, MAROL[1] + 0.001)
    await _distributor(c)
    s = await _cola_scheme(c)
    D = sb("dist@x.test")

    monkeypatch.setattr(settings, "min_pool_shops", 3)  # MIN_POOL_SHOPS gate
    reach = (await c.get(f"/d/schemes/{s['id']}/reach", headers=D)).json()
    assert reach["merchants"] == 2 and reach["will_invite"] == 2 and reach["can_start"] is False
    assert (await c.post(f"/d/schemes/{s['id']}/start-pool", headers=D,
                         json={"target_cases": 4, "deadline_hours": 2})).status_code == 409
    monkeypatch.setattr(settings, "min_pool_shops", 2)
    assert (await c.get(f"/d/schemes/{s['id']}/reach", headers=D)).json()["can_start"] is True
    assert (await c.post(f"/d/schemes/{s['id']}/start-pool", headers=D,
                         json={"target_cases": 5, "deadline_hours": 2})).status_code == 422  # not a slab

    r = await c.post(f"/d/schemes/{s['id']}/start-pool", headers=D, json={"target_cases": 4, "deadline_hours": 2})
    assert r.status_code == 200, r.text
    out = r.json()
    pool = out["pool"]
    assert out["invited"] == 2 and pool["target_cases"] == 4 and pool["disc_bps"] == 300
    assert pool["base_case_price_paise"] == 88_000 and pool["case_price_paise"] == 85_360
    left = (clock.datetime.fromisoformat(pool["deadline"]) - clock.now()).total_seconds() / 3600
    assert 1.9 < left <= 2.0  # real hours
    assert (await c.post(f"/d/schemes/{s['id']}/start-pool", headers=D,
                         json={"target_cases": 4, "deadline_hours": 2})).status_code == 409  # one open pool
    assert (await c.delete(f"/d/schemes/{s['id']}", headers=D)).status_code == 409
    sch = (await c.get("/d/schemes", headers=D)).json()[0]
    assert sch["open_pool"]["id"] == pool["id"] and sch["pools_started"] == 1

    # both shops are invited; a brand-new shop (wallet 0, no sales) joins with starter Pool Credit
    for email in ("a@x.test", "b@x.test"):
        home = (await c.get("/m/home", headers=sb(email))).json()
        assert [p["id"] for p in home["invites"]] == [pool["id"]]
        assert home["invites"][0]["mine"]["suggested_cases"] == 2
        assert any(n["kind"] == "pool_invite" for n in home["nudges"])
        act = (await c.post(f"/pools/{pool['id']}/commit", headers=sb(email),
                            json={"cases": 2, "use_credit": False})).json()
        assert act["payload"]["use_credit"] is True and act["payload"]["credit"]["eligible"] is True, act
        assert act["payload"]["credit"]["limit_paise"] == settings.starter_credit_paise
        conf = await c.post(f"/actions/{act['id']}/confirm", headers=sb(email))
        assert conf.status_code == 200, conf.text
        assert conf.json()["loan"]["amount_paise"] == 2 * 85_360
    got = (await c.get(f"/pools/{pool['id']}", headers=sb("a@x.test"))).json()
    assert got["status"] == "funded" and got["member_count"] == 2

    # ops sees real numbers only
    k = (await c.get("/ops/kpis", headers=sb(OPS_EMAIL))).json()
    assert k["merchants"] == 2 and k["funded_pools"] == 1 and k["pooled_gmv_paise"] == 4 * 85_360
    assert k["loans_paise"] == 4 * 85_360
    assert len((await c.get("/ops/pools", headers=sb(OPS_EMAIL))).json()) == 1
    assert len((await c.get("/ops/hexes", headers=sb(OPS_EMAIL))).json()) >= 1
    kinds = {t["kind"] for t in (await c.get("/ops/txs", headers=sb(OPS_EMAIL))).json()}
    assert kinds <= {"create_pool", "commit", "register_id"} and "register_id" in kinds  # identity at onboarding

    # delivery QR -> payout, trust
    orders = (await c.get("/d/orders", headers=D)).json()
    assert len(orders) == 1 and len(orders[0]["deliveries"]) == 2
    qr = (await c.get(f"/d/deliveries/{pool['id']}/{a['merchant']['id']}/qr", headers=D)).json()
    dl = await c.post("/m/deliveries/confirm", headers=sb("a@x.test"), json={"qr_payload": qr["qr_payload"]})
    assert dl.status_code == 200, dl.text
    assert dl.json()["payout_paise"] == 2 * 85_360 - 2 * 85_360 // 100
    summ = (await c.get("/d/summary", headers=D)).json()
    assert summ["funded_pools"] == 1 and summ["cases_to_deliver"] == 2


async def test_pool_engine_live_uses_real_shops_only(live):
    c = live
    await _shop(c, "a@x.test", "TEST Asha Kirana", *MAROL)
    await _shop(c, "b@x.test", "TEST Bala Store", MAROL[0] + 0.002, MAROL[1] + 0.001)
    await _distributor(c)
    await _cola_scheme(c)
    r = await c.post("/ops/run-pool-engine", headers=sb(OPS_EMAIL))
    assert r.status_code == 200, r.text
    created = r.json()["created"]
    assert len(created) >= 1 and all(p["distributor"]["name"] == "TEST Sai Traders" for p in created)
    async with SessionLocal() as s:
        for p in created:
            invited = (await s.execute(select(Merchant).join(PoolInvite, PoolInvite.merchant_id == Merchant.id)
                                       .where(PoolInvite.pool_id == uuid.UUID(p["id"])))).scalars().all()
            assert len(invited) == 2 and not any(m.is_simulated for m in invited)
    assert (await c.post("/demo/run-pool-engine", headers=sb(OPS_EMAIL))).status_code == 404


async def test_demo_mode_still_shows_simulation(client):
    k = (await client.get("/ops/kpis", headers=O)).json()
    assert k["simulated"] is True and k["merchants"] == 300
    assert len((await client.get("/ops/pools", headers=O)).json()) >= 3


async def test_sandbox_linked_account_sets_up_a_real_shop(live):
    c, H = live, sb("old@x.test")
    me = (await c.get("/me", headers=H)).json()
    async with SessionLocal() as s:
        seeded = (await s.execute(select(Merchant).where(Merchant.is_simulated.is_(True), Merchant.is_demo.is_(False))
                                  .limit(1))).scalars().first()
        p = await s.get(Profile, uuid.UUID(me["profile"]["id"]))
        p.role, p.merchant_id = "merchant", seeded.id  # claimed a seeded shop back in demo mode
        await s.commit()
    me = (await c.get("/me", headers=H)).json()
    assert me["profile"]["role"] is None and me["merchant"] is None
    assert (await c.get("/m/home", headers=H)).status_code == 403
    new = await _shop(c, "old@x.test", "TEST Real Shop", *MAROL)
    assert new["merchant"]["id"] != str(seeded.id) and new["profile"]["role"] == "merchant"
    assert (await c.get("/m/home", headers=H)).status_code == 200


async def test_each_mode_only_closes_its_own_pools(live, monkeypatch):
    """A demo-mode API (demo clock weeks ahead) sharing the database must never fail real pools."""
    from app.services import pools as pools_svc

    c = live
    await _shop(c, "a@x.test", "TEST Asha Kirana", *MAROL)
    await _shop(c, "b@x.test", "TEST Bala Store", MAROL[0] + 0.002, MAROL[1] + 0.001)
    await _distributor(c)
    s = await _cola_scheme(c)
    pool = (await c.post(f"/d/schemes/{s['id']}/start-pool", headers=sb("dist@x.test"),
                         json={"target_cases": 4, "deadline_hours": 1})).json()["pool"]
    monkeypatch.setattr(settings, "demo_mode", True)  # demo clock = 26 Dec, far past the real deadline
    async with SessionLocal() as s2:
        await pools_svc.close_expired(s2)
        assert (await s2.get(Pool, uuid.UUID(pool["id"]))).status == "open"
