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
