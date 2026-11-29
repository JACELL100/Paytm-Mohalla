"""Pincode onboarding: a shop is set up from its PIN, a distributor's coverage is built from the PINs it serves.
No network: Nominatim and India Post are replaced with canned answers."""

from __future__ import annotations

import h3
import pytest

from app.services import onboarding

from .test_live import live, sb  # noqa: F401 - `live` is a fixture

# PIN -> (Nominatim place, India Post answer)
PLACES = {
    "400059": ({"lat": "19.1152", "lon": "72.9187", "category": "place", "type": "postcode",
                "boundingbox": ["19.06", "19.16", "72.86", "72.96"],  # Nominatim's placeholder box for a point
                "address": {"postcode": "400059", "city": "Mumbai", "state": "Maharashtra"}},
               {"localities": ["J.B. Nagar", "Marol Bazar"], "district": "Mumbai", "state": "Maharashtra",
                "found": True}),
    "560034": ({"lat": "12.9254", "lon": "77.6314", "category": "boundary", "type": "postal_code",
                "boundingbox": ["12.910", "12.940", "77.615", "77.645"],
                "address": {"postcode": "560034", "city": "Bengaluru", "state": "Karnataka"}},
               {"localities": ["Koramangala"], "district": "Bangalore", "state": "Karnataka", "found": True}),
}


@pytest.fixture(autouse=True)
def _fake_geo(monkeypatch):
    calls = {"nominatim": 0}

    async def nominatim(path, params):
        calls["nominatim"] += 1
        pin = params.get("postalcode")
        return [PLACES[pin][0]] if pin in PLACES else []

    async def india_post(pin):
        return PLACES[pin][1] if pin in PLACES else {"localities": [], "district": None, "state": None,
                                                     "found": False}

    monkeypatch.setattr(onboarding, "_nominatim", nominatim)
    monkeypatch.setattr(onboarding, "_india_post", india_post)
    onboarding._pin_cache.clear()
    yield calls
    onboarding._pin_cache.clear()


async def test_lookup_point_and_outline(_fake_geo):
    a = await onboarding.pincode_lookup("400059")
    assert (a["lat"], a["lng"]) == (19.1152, 72.9187)
    assert a["radius_km"] == onboarding.PIN_RADIUS_DEFAULT_KM  # a point PIN: the placeholder box is not its size
    assert a["area_name"] == "J.B. Nagar, Mumbai" and a["localities"][0] == "J.B. Nagar"
    assert a["source"] == "osm+indiapost"
    b = await onboarding.pincode_lookup("560034")
    assert onboarding.PIN_RADIUS_MIN_KM <= b["radius_km"] < 3  # sized from the real postal outline
    n = _fake_geo["nominatim"]
    await onboarding.pincode_lookup("400059")
    assert _fake_geo["nominatim"] == n  # cached


@pytest.mark.parametrize("pin", ["012345", "40005", "4000599", "abcdef"])
def test_clean_pincode_rejects_garbage(pin):
    with pytest.raises(Exception) as e:
        onboarding.clean_pincode(pin, required=True)
    assert getattr(e.value, "status_code", None) == 422


def test_clean_postcode_from_osm_text():
    assert onboarding.clean_postcode("400 059") == "400059"
    assert onboarding.clean_postcode("x;400072") == "400072"
    assert onboarding.clean_postcode("SW1A 1AA") is None


async def test_geo_endpoints(live):  # noqa: F811
    c = live
    r = await c.get("/geo/pincode/400059", headers=sb("p@x.test"))
    assert r.status_code == 200, r.text
    assert r.json()["district"] == "Mumbai"
    assert (await c.get("/geo/pincode/999999", headers=sb("p@x.test"))).status_code == 404
    assert (await c.get("/geo/pincode/12", headers=sb("p@x.test"))).status_code == 422
    cells = (await c.get("/geo/cells?pincodes=400059,560034", headers=sb("p@x.test"))).json()
    ids = {x["h3"] for x in cells}
    assert h3.latlng_to_cell(19.1152, 72.9187, 7) in ids and h3.latlng_to_cell(12.9254, 77.6314, 7) in ids


async def test_shop_set_up_from_pincode(live):  # noqa: F811
    c = live
    info = (await c.get("/geo/pincode/400059", headers=sb("pinshop@x.test"))).json()
    r = await c.post("/onboarding/merchant", headers=sb("pinshop@x.test"), json={
        "shop_name": "PIN Kirana", "owner_name": "Asha Patil", "category": "kirana", "lang": "hi",
        "lat": info["lat"], "lng": info["lng"], "area_name": info["area_name"], "pincode": "400 059"})
    assert r.status_code == 200, r.text
    m = r.json()["merchant"]
    assert m["pincode"] == "400059" and m["area_name"] == "J.B. Nagar, Mumbai"
    bad = await c.post("/onboarding/merchant", headers=sb("pinshop2@x.test"), json={
        "shop_name": "Bad PIN", "owner_name": "Asha Patil", "category": "kirana", "lat": 19.1, "lng": 72.9,
        "pincode": "12345"})
    assert bad.status_code == 422


async def test_distributor_coverage_from_pincodes(live):  # noqa: F811
    c = live
    r = await c.post("/onboarding/distributor", headers=sb("pindist@x.test"), json={
        "company_name": "TEST PIN Traders", "pincodes": ["400059", "560034"], "categories": ["cold_drinks"]})
    assert r.status_code == 200, r.text
    d = r.json()["distributor"]
    assert d["pincodes"] == ["400059", "560034"]
    assert h3.latlng_to_cell(19.1152, 72.9187, 7) in d["coverage_h3"]
    assert h3.latlng_to_cell(12.9254, 77.6314, 7) in d["coverage_h3"]

    # hexagons picked on the map win over the PIN circles; the PINs are still saved
    one = h3.latlng_to_cell(19.1152, 72.9187, 7)
    p = (await c.patch("/d/profile", headers=sb("pindist@x.test"),
                       json={"coverage_h3": [one], "pincodes": ["400059"]})).json()
    assert p["distributor"]["coverage_h3"] == [one] and p["distributor"]["pincodes"] == ["400059"]

    # the distributor's supply watch only lists what it supplies
    body = (await c.get("/supply-risk", headers=sb("pindist@x.test"))).json()
    assert body["categories"] == ["cold_drinks"]
    assert all(x["sku"]["category"] == "cold_drinks" for x in body["products"])
