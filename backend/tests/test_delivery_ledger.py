"""Delivery QR on-chain (DeliveryLedger) in CHAIN_MODE=off: issue -> scan -> decide, plus the security cases."""

from __future__ import annotations

from .conftest import D, M, O
from .shapes import TXREF, has
from .test_api import _commit_and_fill, me_id

VOUCHER = {"id", "voucher_hash", "qr_url", "status", "pool", "merchant", "distributor", "identity", "cases",
           "amount_paise", "decision", "cases_received", "note", "note_hash", "issued_at", "expires_at", "decided_at",
           "issue_tx", "decision_tx", "release_tx", "cancel_tx", "issue_id", "explorer_urls", "contracts"}


async def _setup(client):
    pool = await _commit_and_fill(client)
    mid = await me_id(client)
    orders = (await client.get("/d/orders", headers=D)).json()
    order = next(o for o in orders if o["pool"]["id"] == pool["id"])
    other = next(d["merchant"]["id"] for d in order["deliveries"] if d["merchant"]["id"] != mid)
    return pool, mid, other


async def test_issue_scan_decide_received(client):
    pool, mid, other = await _setup(client)
    r = await client.post("/d/vouchers", headers=D, json={"pool_id": pool["id"], "merchant_id": mid})
    assert r.status_code == 200, r.text
    v = r.json()
    has(v, VOUCHER)
    vh = v["voucher_hash"]
    assert v["status"] == "issued" and v["cases"] == 6 and v["qr_url"].endswith(f"/v/{vh}")
    has(v["issue_tx"], TXREF)
    assert v["issue_tx"]["kind"] == "issue_voucher" and v["identity"]["merchant_id"] == mid
    # raising again returns the same active voucher
    assert (await client.post("/d/vouchers", headers=D, json={"pool_id": pool["id"], "merchant_id": mid})
            ).json()["voucher_hash"] == vh
    assert [x["voucher_hash"] for x in (await client.get("/m/vouchers", headers=M)).json()] == [vh]

    # forged / not a QR / copied to another shop
    forged = vh[:-4] + ("0000" if not vh.endswith("0000") else "1111")
    r = await client.post("/m/vouchers/scan", headers=M, json={"qr": forged})
    assert r.status_code == 404 and r.json()["code"] == "unknown_voucher"
    r = await client.post("/m/vouchers/scan", headers=M, json={"qr": "MOHALLA1.abc.def"})
    assert r.status_code == 400 and r.json()["code"] == "not_mohalla_qr"
    ov = (await client.post("/d/vouchers", headers=D, json={"pool_id": pool["id"], "merchant_id": other})).json()
    r = await client.post("/m/vouchers/scan", headers=M, json={"qr": ov["qr_url"]})
    assert r.status_code == 403 and r.json()["code"] == "wrong_shop"

    # scan by URL and by bare upper-case hash
    s = (await client.post("/m/vouchers/scan", headers=M, json={"qr": v["qr_url"]})).json()
    assert s["can_decide"] and s["checks"]["on_chain"] == "simulated"
    assert (await client.post("/m/vouchers/scan", headers=M, json={"qr": vh[2:].upper()})).status_code == 200

    # partial with too many cases is rejected
    r = await client.post("/m/vouchers/decide", headers=M, json={"qr": vh, "decision": "partial", "cases_received": 6})
    assert r.status_code == 422 and r.json()["code"] == "bad_decision"

    d = await client.post("/m/vouchers/decide", headers=M, json={"qr": vh, "decision": "received", "note": "TEST ok"})
    assert d.status_code == 200, d.text
    d = d.json()
    assert d["voucher"]["status"] == "received" and d["decision_tx"]["kind"] == "record_decision"
    assert d["release_tx"]["kind"] == "deliver" and d["trust"]["delta"] > 0 and d["issue"] is None
    amount = 6 * pool["case_price_paise"]
    assert d["payout_paise"] == amount - amount // 100
    assert d["pool"]["mine"]["delivery_status"] == "delivered"

    # reuse
    r = await client.post("/m/vouchers/decide", headers=M, json={"qr": vh, "decision": "received"})
    assert r.status_code == 409 and r.json()["code"] == "already_used"

    # public verify: masked, no auth
    p = await client.get(f"/verify/{vh}")
    assert p.status_code == 200
    p = p.json()
    assert p["valid"] and p["status"] == "received" and p["shop"]["merchant_id"] == mid
    assert "note" not in p and "phone" not in str(p) and p["release_tx"]["kind"] == "deliver"
    assert (await client.get(f"/verify/{forged}")).status_code == 404


async def test_partial_expiry_cancel(client):
    pool, mid, other = await _setup(client)
    v = (await client.post("/d/vouchers", headers=D, json={"pool_id": pool["id"], "merchant_id": mid})).json()
    d = (await client.post("/m/vouchers/decide", headers=M,
                           json={"qr": v["qr_url"], "decision": "partial", "cases_received": 4})).json()
    assert d["voucher"]["status"] == "partial" and d["voucher"]["cases_received"] == 4
    assert d["release_tx"] is None and d["issue"]["kind"] == "short_stock"
    assert d["pool"]["mine"]["delivery_status"] == "pending"  # no release; refundable after the deadline
    calls = (await client.get("/calls", headers=O)).json()
    assert not any(c.get("issue_id") == d["issue"]["id"] for c in calls)  # no phone calls queued

    # a fresh QR can be raised for the redelivery; cancel works; then expiry
    v2 = (await client.post("/d/vouchers", headers=D, json={"pool_id": pool["id"], "merchant_id": mid})).json()
    assert v2["voucher_hash"] != v["voucher_hash"]
    c = (await client.post(f"/d/vouchers/{v2['voucher_hash']}/cancel", headers=D)).json()
    assert c["status"] == "cancelled" and c["cancel_tx"]["kind"] == "cancel_voucher"
    r = await client.post("/m/vouchers/scan", headers=M, json={"qr": v2["qr_url"]})
    assert r.status_code == 409 and r.json()["code"] == "cancelled"

    v3 = (await client.post("/d/vouchers", headers=D, json={"pool_id": pool["id"], "merchant_id": mid})).json()
    await client.post("/demo/clock", headers=O, json={"advance_minutes": 25 * 60})
    r = await client.post("/m/vouchers/scan", headers=M, json={"qr": v3["qr_url"]})
    assert r.status_code == 410 and r.json()["code"] == "expired"
    assert (await client.get(f"/verify/{v3['voucher_hash']}")).json()["status"] == "expired"


async def test_not_received_ops_list_and_legacy_demo_qr(client):
    pool, mid, other = await _setup(client)
    # demo pools keep the old HMAC QR on the legacy endpoint
    q = (await client.get(f"/d/deliveries/{pool['id']}/{mid}/qr", headers=D)).json()
    assert q["qr_payload"].startswith("MOHALLA1.")

    v = (await client.post("/d/vouchers", headers=D, json={"pool_id": pool["id"], "merchant_id": mid})).json()
    d = await client.post("/m/vouchers/decide", headers=M, json={"qr": v["voucher_hash"], "decision": "not_received",
                                                                 "note": "TEST nothing came"})
    assert d.status_code == 200, d.text
    d = d.json()
    assert d["voucher"]["status"] == "not_received" and d["voucher"]["cases_received"] == 0
    assert d["release_tx"] is None and d["payout_paise"] is None and d["issue"]["kind"] == "cannot_deliver"
    assert d["pool"]["mine"]["delivery_status"] == "pending"
    calls = (await client.get("/calls", headers=O)).json()
    assert not any(c.get("issue_id") == d["issue"]["id"] for c in calls)

    # ops "Delivery proofs"
    assert (await client.get("/ops/vouchers", headers=M)).status_code == 403
    lst = (await client.get(f"/ops/vouchers?pool_id={pool['id']}", headers=O)).json()
    assert [x["voucher_hash"] for x in lst] == [v["voucher_hash"]]
    has(lst[0], VOUCHER)
    assert (await client.get("/ops/vouchers?status=not_received", headers=O)).json()[0]["voucher_hash"] == \
        v["voucher_hash"]
    st = (await client.get("/ops/vouchers/stats", headers=O)).json()
    assert st["by_status"]["not_received"] >= 1 and st["identities"]["registered"] + st["identities"]["pending"] >= 1
    b = await client.post("/ops/identities/backfill", headers=O)
    assert b.status_code == 200 and b.json()["checked"] == 0  # demo: no real shops

    # identity: only merchant id, shop name and wallet
    ident = (await client.get("/m/identity", headers=M)).json()
    assert set(ident) == {"merchant_id", "merchant_id_hex", "shop_name", "wallet", "registered", "tx", "explorer_url"}
    assert ident["merchant_id_hex"] == "0x" + mid.replace("-", "") + "00" * 16


async def test_issue_needs_funded_pool(client):
    p = (await client.get("/pools?scope=all", headers=M)).json()
    open_pool = next(x for x in p if x["status"] == "open")
    mid = await me_id(client)
    r = await client.post("/d/vouchers", headers=D, json={"pool_id": open_pool["id"], "merchant_id": mid})
    assert r.status_code in (404, 409) and r.json()["code"] in ("pool_not_funded", "not_found")


async def test_chain_mode_checks(client, monkeypatch):
    """CHAIN_MODE local/sepolia: the scan refuses a QR whose issue tx isn't mined yet, accepts it once the contract
    shows it issued, and real time (the on-chain expiresAt) expires a voucher even if the demo clock is frozen."""
    import uuid

    from app.chain import config as chain_config
    from app.core.config import settings
    from app.core.db import SessionLocal
    from app.models_delivery import DeliveryVoucher
    from app.services import delivery as svc

    pool, mid, _other = await _setup(client)
    v = (await client.post("/d/vouchers", headers=D, json={"pool_id": pool["id"], "merchant_id": mid})).json()
    onchain = {"v": None}

    async def fake_on_chain(_vh):
        return onchain["v"]

    monkeypatch.setattr(svc, "_on_chain", fake_on_chain)
    monkeypatch.setattr(settings, "chain_mode", "local")
    chain_config.deployment.cache_clear()
    try:
        r = await client.post("/m/vouchers/scan", headers=M, json={"qr": v["qr_url"]})
        assert r.status_code == 409 and r.json()["code"] == "pending_on_chain"
        onchain["v"] = {"status": "issued", "decision": None, "cases_received": None, "merchant": "", "distributor": ""}
        s = (await client.post("/m/vouchers/scan", headers=M, json={"qr": v["qr_url"]})).json()
        assert s["checks"]["on_chain"] == "confirmed"
        assert s["voucher"]["contracts"]["delivery_ledger"]  # deployment.local.json
        onchain["v"] = {**onchain["v"], "status": "decided"}
        r = await client.post("/m/vouchers/scan", headers=M, json={"qr": v["qr_url"]})
        assert r.status_code == 409 and r.json()["code"] == "already_used"
    finally:
        monkeypatch.setattr(settings, "chain_mode", "off")
        chain_config.deployment.cache_clear()

    async with SessionLocal() as s:  # the on-chain expiry (real time) has passed
        row = await s.get(DeliveryVoucher, uuid.UUID(v["id"]))
        row.expires_at_unix = 1_000_000
        await s.commit()
    r = await client.post("/m/vouchers/scan", headers=M, json={"qr": v["qr_url"]})
    assert r.status_code == 410 and r.json()["code"] == "expired"


def test_voucher_hash_and_qr_parsing():
    from eth_abi import encode
    from eth_utils import keccak

    from app.chain import ledger

    vid, pid, salt = "0x" + "11" * 32, "0x" + "22" * 32, "0x" + "33" * 32
    m, d = "0x" + "aa" * 20, "0x" + "bb" * 20
    want = "0x" + keccak(encode(["bytes32", "bytes32", "address", "address", "uint32", "uint256", "uint64", "bytes32"],
                                [bytes.fromhex("11" * 32), bytes.fromhex("22" * 32), m, d, 6, 123_456, 1_800_000_000,
                                 bytes.fromhex("33" * 32)])).hex()
    got = ledger.voucher_hash(voucher_id=vid, pool_id=pid, merchant=m, distributor=d, cases=6, amount=123_456,
                              expires_at=1_800_000_000, salt=salt)
    assert got == want
    h = "0x" + "ab" * 32
    assert ledger.parse_qr(f"https://paytm-mohalla.vercel.app/v/{h}") == h
    assert ledger.parse_qr(f"http://localhost:3000/v/{h.upper()[2:]}?x=1") == h
    assert ledger.parse_qr(h[2:].upper()) == h
    assert ledger.parse_qr("MOHALLA1.abc.def") is None and ledger.parse_qr(h + "00") is None
    assert ledger.qr_url(h) == f"https://paytm-mohalla.vercel.app/v/{h}"
