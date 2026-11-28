"""Phone-call API: contacts + consent, queueing rules, visibility, issue fan-out. (The worker is tested in
test_calling.py.)"""

from __future__ import annotations

import pytest

from app.services import calls as svc

from .conftest import D, M, O


async def _join_cola(client) -> dict:
    """Ramesh joins the Cola pool and the pool is filled, so it has members and is funded."""
    home = (await client.get("/m/home", headers=M)).json()
    cola = next(p for p in home["invites"] if "Cola" in p["sku"]["name"])
    act = (await client.post(f"/pools/{cola['id']}/commit", headers=M, json={"cases": 6, "use_credit": True})).json()
    assert (await client.post(f"/actions/{act['id']}/confirm", headers=M)).status_code == 200
    await client.post(f"/demo/pools/{cola['id']}/simulate-joins", headers=O, json={"fill": True})
    return cola


async def test_contact_roundtrip_and_validation(client):
    assert (await client.get("/m/contact", headers=M)).status_code == 200
    bad = await client.put("/m/contact", headers=M, json={"phone": "12345678", "consent": True})
    assert bad.status_code == 422
    r = await client.put("/m/contact", headers=M, json={"phone": "098765 43210", "consent": True, "lang": "en"})
    j = r.json()
    assert r.status_code == 200 and j["phone"] == "+919876543210" and j["consent"] and j["lang"] == "en"
    assert "43210" not in j["phone_masked"]
    j = (await client.put("/m/contact", headers=M, json={"phone": "+91 98765 43210", "consent": False})).json()
    assert j["consent"] is False and j["consent_at"] is None


async def test_call_me_queues_once_and_is_private(client):
    await client.put("/m/contact", headers=M, json={"phone": "+919800000001", "consent": False})
    r = await client.post("/m/call-me", headers=M)  # asking for a call is consent for that call
    assert r.status_code == 200 and r.json()["status"] == "queued" and r.json()["purpose"] == "assist"
    again = await client.post("/m/call-me", headers=M)
    assert again.json()["id"] == r.json()["id"]
    cid = r.json()["id"]
    assert (await client.get(f"/calls/{cid}", headers=M)).json()["turns"] == []
    assert (await client.get(f"/calls/{cid}", headers=D)).status_code == 404  # not the distributor's business
    assert any(c["id"] == cid for c in (await client.get("/calls", headers=O)).json())
    cancelled = (await client.post(f"/calls/{cid}/cancel", headers=M)).json()
    assert cancelled["status"] == "cancelled" and cancelled["merchant"]["name"]


async def test_ops_call_rules(client):
    r = await client.post("/calls", headers=O, json={"to_number": "9811111111", "purpose": "test"})
    assert r.status_code == 422  # raw number needs confirmed consent
    r = await client.post("/calls", headers=O, json={"to_number": "9811111111", "purpose": "test",
                                                     "consent_confirmed": True})
    assert r.status_code == 200 and r.json()["merchant"] is None
    assert (await client.post("/calls", headers=M, json={"to_number": "9811111111"})).status_code == 403
    assert (await client.post("/calls", headers=O, json={"purpose": "nope", "to_number": "9811111112",
                                                         "consent_confirmed": True})).status_code == 422
    contacts = (await client.get("/calls/contacts", headers=O)).json()
    assert all(c["phone"] is None for c in contacts)  # full numbers never leave the API


async def test_issue_calls_only_consenting_members(client, monkeypatch):
    monkeypatch.setattr(svc, "within_hours", lambda now=None: True)
    await client.put("/m/contact", headers=M, json={"phone": "+919822222222", "consent": True})
    cola = await _join_cola(client)
    r = await client.post("/d/issues", headers=D, json={"pool_id": cola["id"], "kind": "delayed",
                                                        "note": "truck breakdown", "eta": "kal 6 baje"})
    j = r.json()
    assert r.status_code == 200, j
    assert len(j["calls"]) == 1 and j["calls"][0]["purpose"] == "issue"
    assert j["calls"][0]["merchant"]["name"] == "Ramesh General Store"
    assert j["calls"][0]["context"]["eta"] == "kal 6 baje" and j["calls"][0]["context"]["cases"] == 6
    assert len(j["skipped"]) >= 1 and all("phone" in s or "agreed" in s for s in j["skipped"])
    issues = (await client.get("/d/issues", headers=D)).json()
    assert issues[0]["id"] == j["issue"]["id"]
    by_issue = (await client.get(f"/calls?issue_id={j['issue']['id']}", headers=D)).json()
    assert [c["id"] for c in by_issue] == [j["calls"][0]["id"]]


async def test_distributor_calls_respect_hours(client, monkeypatch):
    monkeypatch.setattr(svc, "within_hours", lambda now=None: False)
    await client.put("/m/contact", headers=M, json={"phone": "+919833333333", "consent": True})
    cola = await _join_cola(client)
    j = (await client.post("/d/issues", headers=D, json={"pool_id": cola["id"], "kind": "short_stock"})).json()
    assert j["calls"] == [] and any("India time" in s for s in j["skipped"])
    # ops can still call (e.g. a live demo at night)
    j = (await client.post("/d/issues", headers=O, json={"pool_id": cola["id"], "kind": "short_stock"})).json()
    assert len(j["calls"]) == 1


async def test_gateway_status_without_worker(client):
    g = (await client.get("/calls/gateway", headers=O)).json()
    assert g["online"] is False and g["phone_connected"] is False


def test_phone_normalisation():
    assert svc.normalize_phone("98765 43210") == "+919876543210"
    assert svc.normalize_phone("+91-98765-43210") == "+919876543210"
    assert svc.normalize_phone("+14155550123") == "+14155550123"
    with pytest.raises(Exception):
        svc.normalize_phone("+91 12345")
