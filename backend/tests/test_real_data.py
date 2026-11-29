"""Real data: statement parsing (several layouts), upload -> forecast basis, voice sales entry, bill apply,
test top-up and Paytm webhook auth. Uses a fresh shop ("TEST Real Data Store", token dev-testshop) so the
seeded demo shop is untouched."""

from __future__ import annotations

import io
import uuid
from datetime import date

import pytest
import pytest_asyncio

from app.core.config_data import data_settings
from app.core.db import SessionLocal
from app.models import CategoryMix, Invoice, Merchant, Profile, Sku
from app.services import paytm
from app.services.intent import parse
from app.services.invoices import match_items
from app.services.statement_parser import (
    StatementError,
    parse_amount,
    parse_date,
    parse_statement,
    parse_time,
)
from ml.samples import paytm_sample

from .conftest import M, O

T = {"Authorization": "Bearer dev-testshop"}
SHOP_ID = uuid.UUID("00000000-0000-4000-8000-00000000b001")


@pytest.fixture(autouse=True)
def _offline(monkeypatch):
    monkeypatch.setattr(data_settings, "weather_live", False)
    monkeypatch.setattr(data_settings, "paytm_merchant_key", None)
    monkeypatch.setattr(data_settings, "paytm_webhook_secret", None)
    monkeypatch.setattr(data_settings, "paytm_mid", None)


@pytest_asyncio.fixture
async def shop(client):
    """A brand-new shop with no sales (re-created clean for every test)."""
    from sqlalchemy import delete

    from app.models import DailySale, Forecast, Inventory, Transaction
    from app.models_data import MerchantPaytmLink, PaytmPayment, SalesUpload, WalletTopup
    from app.services import cache, forecasts

    async with SessionLocal() as s:
        for model in (SalesUpload, WalletTopup, MerchantPaytmLink, DailySale, Transaction, Forecast, Inventory,
                      CategoryMix, Invoice):
            await s.execute(delete(model).where(model.merchant_id == SHOP_ID))
        await s.execute(delete(PaytmPayment))
        if not await s.get(Merchant, SHOP_ID):
            s.add(Merchant(id=SHOP_ID, shop_no=9001, name="TEST Real Data Store", owner_name="Test Owner",
                           category="kirana", lat=19.111, lng=72.881, h3_r8="8860145b4bfffff", h3_r7="87601459bffffff",
                           area_name="Marol", lang="hi", wallet_index=99_001,
                           wallet_address="0x000000000000000000000000000000000000b001", wallet_balance_paise=0,
                           seed_balance_paise=0, base_daily_paise=0, onboarded_on=date(2026, 11, 29), is_demo=False))
            s.add(Profile(id=uuid.uuid4(), role="merchant", merchant_id=SHOP_ID, display_name="Test",
                          dev_token="dev-testshop", lang="hi"))
        m = await s.get(Merchant, SHOP_ID)
        m.wallet_balance_paise = 0
        await s.commit()
    forecasts.invalidate(SHOP_ID)
    cache.invalidate_all()
    return client


# ------------------------------------------------------------------ parser: values
@pytest.mark.parametrize("raw,expected", [
    ("28/11/2026", date(2026, 11, 28)), ("28-11-26 14:02", date(2026, 11, 28)), ("2026-11-28T09:15:00", date(2026, 11, 28)),
    ("28 Nov 2026, 02:32 PM", date(2026, 11, 28)), ("Nov 28, 2026", date(2026, 11, 28)), ("28-Nov-2026", date(2026, 11, 28)),
    ("११/१२/२०२६", date(2026, 12, 11)), ("12/28/2026", date(2026, 12, 28)), (46354, date(2026, 11, 28)),
    ("Total", None), ("", None),
])
def test_parse_date(raw, expected):
    assert parse_date(raw) == expected


@pytest.mark.parametrize("raw,paise", [
    ("₹1,25,000.50", 12_500_050), ("Rs. 500/-", 50_000), ("INR 1,250", 125_000), ("+₹250", 25_000),
    ("(300.00)", -30_000), ("500.00 Dr", -50_000), (149.5, 14_950), ("-75", -7_500), ("abc", None), ("--", None),
])
def test_parse_amount(raw, paise):
    assert parse_amount(raw) == paise


def test_parse_time():
    assert parse_time("02:32:10 PM").hour == 14 and parse_time("28/11/2026 09:05").minute == 5
    assert parse_time("12:10 AM").hour == 0 and parse_time("no time") is None


# ------------------------------------------------------------------ parser: layouts
def _csv(text: str) -> bytes:
    return text.encode("utf-8")


def test_layout_sample_csv_and_xlsx():
    rows = paytm_sample.generate(end=date(2026, 11, 28), days=30, seed=3)
    ok = [r for r in rows if r["status"] == "SUCCESS"]
    for data, name in ((paytm_sample.csv_bytes(rows), "s.csv"), (paytm_sample.xlsx_bytes(rows), "s.xlsx")):
        res = parse_statement(data, name)
        assert len(res.txns) == len(ok), name
        assert sum(t.amount_paise for t in res.txns) == sum(r["amount_paise"] for r in ok)
        daily = res.daily()
        assert len(daily) == 30 and min(daily) == date(2026, 10, 30) and max(daily) == date(2026, 11, 28)
        assert res.skipped.get("not_successful") == len(rows) - len(ok)


def test_layout_hindi_headers():
    data = _csv("दिनांक,समय,ग्राहक,राशि (₹),स्थिति\n"
                "28/11/2026,10:15,Rahul,\"₹1,250.00\",सफल\n"
                "28/11/2026,11:00,Priya,₹300,असफल\n"
                "29/11/2026,09:00,Amit,\"₹2,000\",सफल\n")
    res = parse_statement(data, "hindi.csv")
    assert [t.amount_paise for t in res.txns] == [125_000, 200_000]
    assert res.columns["amount"].startswith("राशि") and res.skipped == {"not_successful": 1}


def test_layout_settlement_report_net_and_gross():
    # settlement-style export: gross "Amount" next to "Net Amount" (after commission) and a settlement date
    data = _csv("Order_ID;Transaction_Date;Settled_Date;Amount;Commission;Net_Amount;Status;Payment_Mode\n"
                "A1;2026-11-27 18:20:11;2026-11-28;1000.00;5.00;995.00;TXN_SUCCESS;UPI\n"
                "A2;2026-11-27 19:00:00;;450.00;0;0;TXN_FAILURE;UPI\n"
                "A3;2026-11-28 08:00:00;2026-11-29;200.00;1.00;199.00;TXN_SUCCESS;Wallet\n")
    res = parse_statement(data, "settlement.csv")
    assert res.columns["amount"] == "Amount" and "Transaction" in res.columns["date"]
    assert [(t.day, t.amount_paise) for t in res.txns] == [(date(2026, 11, 27), 100_000), (date(2026, 11, 28), 20_000)]


def test_layout_bank_style_credit_debit():
    data = _csv("Account statement\n\nDate\tNarration\tDebit\tCredit\tBalance\n"
                "27-Nov-2026\tUPI/CR/Rahul\t\t520.00\t10,520.00\n"
                "27-Nov-2026\tUPI/DR/Supplier\t2,000.00\t\t8,520.00\n"
                "28-Nov-2026\tUPI/CR/Asha\t\t80.00\t8,600.00\n")
    res = parse_statement(data, "bank.tsv")
    assert [t.amount_paise for t in res.txns] == [52_000, 8_000] and res.skipped == {"outgoing": 1}


def _mini_pdf(lines: list[str]) -> bytes:
    content = "BT /F1 10 Tf 40 800 Td 14 TL " + " ".join(f"({x}) Tj T*" for x in lines) + " ET"
    objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R "
            "/Resources << /Font << /F1 5 0 R >> >> >>",
            f"<< /Length {len(content)} >>\nstream\n{content}\nendstream",
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offs = []
    for i, o in enumerate(objs, 1):
        offs.append(out.tell())
        out.write(f"{i} 0 obj\n{o}\nendobj\n".encode())
    x = out.tell()
    out.write(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode())
    for o in offs:
        out.write(f"{o:010d} 00000 n \n".encode())
    out.write(f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n".encode())
    return out.getvalue()


def test_layout_pdf_text_lines():
    pdf = _mini_pdf(["Paytm for Business - Payment Statement", "Date Time Payment ID Amount Status",
                     "27 Nov 2026 10:15 AM T1001 Rs. 1,250.00 Success",
                     "27 Nov 2026 11:30 AM T1002 Rs. 300.00 Failed",
                     "28 Nov 2026 07:45 PM T1003 Rs. 99.50 Success"])
    res = parse_statement(pdf, "statement.pdf")
    assert res.format == "pdf"
    assert [(t.day, t.amount_paise) for t in res.txns] == [(date(2026, 11, 27), 125_000), (date(2026, 11, 28), 9_950)]
    assert res.txns[1].ts.hour == 19


def test_layout_errors():
    with pytest.raises(StatementError):
        parse_statement(b"hello,world\n1,2\n", "x.csv")
    with pytest.raises(StatementError):
        parse_statement(b"", "x.csv")
    with pytest.raises(StatementError):
        parse_statement(b"Date,Amount,Status\n28/11/2026,100,FAILED\n", "x.csv")


# ------------------------------------------------------------------ voice sales intent
@pytest.mark.parametrize("text,paise,offset", [
    ("aaj 4200 ki bikri hui", 420_000, 0), ("kal 3,500 ka sale", 350_000, 1), ("आज ४२०० की बिक्री हुई", 420_000, 0),
    ("कल की बिक्री 3500 रुपये", 350_000, 1), ("today's sales were 4,200 rupees", 420_000, 0),
    ("aaj chaar hazaar do sau ki bikri hui", 420_000, 0), ("aaj ki bikri 4.2k", 420_000, 0),
    ("parso 1.5 lakh ka galla", 15_000_000, 2), ("chai ki bikri 800 hui", 80_000, 0),
    ("yesterday sales 3200", 320_000, 1),
])
def test_sales_intent(text, paise, offset):
    it = parse(text)
    assert (it.kind, it.amount_paise, it.day_offset) == ("record_sales", paise, offset), (text, it)


@pytest.mark.parametrize("text", ["is hafte bikri kaisi rahegi", "aaj kitni bikri hui", "haan 6 case daal do",
                                  "kal kitna sale hoga", "5 case cola sale pe"])
def test_not_sales_intent(text):
    assert parse(text).kind != "record_sales"


# ------------------------------------------------------------------ upload -> forecast basis
async def test_new_shop_gets_labelled_estimate(shop):
    home = (await shop.get("/m/home", headers=T)).json()
    assert home["forecasts"] and all(f["basis"] == "estimate" for f in home["forecasts"])
    assert "अनुमान" in home["forecasts"][0]["explanation_hi"]
    s = (await shop.get("/m/sales", headers=T)).json()
    assert s["basis"] == "estimate" and s["days_of_sales"] == 0 and s["days_needed"] == 14 and s["last_upload"] is None


async def test_upload_statement_then_forecast_from_own_sales(shop):
    rows = paytm_sample.generate(end=date(2026, 12, 25), days=60, seed=11)
    ok_total = sum(r["amount_paise"] for r in rows if r["status"] == "SUCCESS")
    data = paytm_sample.csv_bytes(rows)
    r = await shop.post("/m/sales/upload", headers=T, files={"file": ("paytm.csv", data, "text/csv")})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["upload"]["days"] == 60 and j["upload"]["total_paise"] == ok_total and j["upload"]["source"] == "paytm_csv"
    assert j["basis"] == "your_sales" and j["days_of_sales"] == 60
    assert j["forecasts"] and all(f["basis"] == "your_sales" for f in j["forecasts"])
    assert "आपकी पिछले 60 दिन की बिक्री" in j["forecasts"][0]["explanation_hi"]
    assert "your last 60 days of sales" in j["forecasts"][0]["explanation_en"]
    s = (await shop.get("/m/sales", headers=T)).json()
    assert len(s["days"]) == 60 and s["total_paise"] == ok_total and s["last_upload"]["rows_used"] > 0
    # re-uploading the same statement (as XLSX) replaces those days: totals unchanged
    r = await shop.post("/m/sales/upload?sample=true", headers=T,
                        files={"file": ("paytm.xlsx", paytm_sample.xlsx_bytes(rows), "application/octet-stream")})
    assert r.status_code == 200 and r.json()["upload"]["source"] == "sample_xlsx"
    s = (await shop.get("/m/sales", headers=T)).json()
    assert s["total_paise"] == ok_total
    f = (await shop.get("/forecasts/staples", headers=T)).json()
    assert f["basis"] == "your_sales" and f["reason"]["basis"] == "your_sales" and len(f["forecast"]) == 28
    # bad file -> 422 with a readable message
    r = await shop.post("/m/sales/upload", headers=T, files={"file": ("x.csv", b"a,b\n1,2\n", "text/csv")})
    assert r.status_code == 422 and "date and amount" in r.json()["detail"]


async def test_sample_download(shop):
    for fmt in ("csv", "xlsx"):
        r = await shop.get(f"/m/sales/sample?format={fmt}", headers=T)
        assert r.status_code == 200 and "attachment" in r.headers["content-disposition"]
        assert len(parse_statement(r.content, f"x.{fmt}").daily()) == 60


async def test_demo_shop_forecast_keeps_basis(client):
    home = (await client.get("/m/home", headers=M)).json()
    assert all(f["basis"] == "your_sales" for f in home["forecasts"])  # seeded (sandbox) shop has 2 years


# ------------------------------------------------------------------ voice entry
async def test_voice_records_sales(shop):
    r = (await shop.post("/voice/turn", headers=T, data={"text": "aaj 4200 ki bikri hui", "lang": "hi"})).json()
    assert r["recorded_sales"]["amount_paise"] == 420_000 and r["recorded_sales"]["day"] == "2026-12-26"
    assert "₹4,200" in r["reply_text"] and "13 दिन" in r["reply_text"]
    r = (await shop.post("/voice/turn", headers=T, data={"text": "yesterday sales were 3,500", "lang": "en"})).json()
    assert r["recorded_sales"]["day"] == "2026-12-25" and "yesterday" in r["reply_text"]
    s = (await shop.get("/m/sales", headers=T)).json()
    assert {d["day"]: d["amount_paise"] for d in s["days"]} == {"2026-12-25": 350_000, "2026-12-26": 420_000}
    # manual entry (same thing from the app) replaces the day's total
    r = await shop.post("/m/sales/entry", headers=T, json={"amount_paise": 500_000, "day": "today"})
    assert r.status_code == 200 and r.json()["days_of_sales"] == 2
    assert (await shop.post("/m/sales/entry", headers=T, json={"amount_paise": 500, "day": "2027-01-05"})).status_code == 400


# ------------------------------------------------------------------ bill reader
async def test_bill_reader_needs_key_and_apply_updates_stock(shop):
    r = await shop.post("/invoices", headers=T, files={"image": ("bill.jpg", b"\xff\xd8\xff" + b"0" * 50, "image/jpeg")})
    assert r.status_code == 503 and "GROQ_API_KEY" in r.json()["detail"]
    async with SessionLocal() as s:
        from sqlalchemy import select

        skus = (await s.execute(select(Sku))).scalars().all()
        items = match_items([{"name": "COLA 2 LTR PET", "qty": 3, "unit": "case", "rate": 900, "amount": 2700},
                             {"name": "Tata Salt 1kg", "qty": 10, "unit": "pcs", "rate": 22, "amount": 220},
                             {"name": "Mystery Item XYZ", "qty": 1, "unit": "pc", "rate": 5, "amount": 5}], skus)
        assert items[0]["sku_name"] == "Cola 2L" and items[0]["qty_units"] == 27 and items[0]["in_cases"]
        assert items[1]["sku_name"] == "Iodised Salt 1kg" and items[1]["qty_units"] == 10
        assert items[2]["sku_id"] is None
        inv = Invoice(merchant_id=SHOP_ID, status="parsed", parsed={"items": items}, created_at=None)
        s.add(inv)
        await s.commit()
        inv_id = str(inv.id)
    got = (await shop.get(f"/invoices/{inv_id}", headers=T)).json()
    assert len(got["items"]) == 3 and len(got["skus"]) > 20
    r = await shop.post(f"/invoices/{inv_id}/apply", headers=T, json={"items": [
        {"line": 0, "sku_id": items[0]["sku_id"], "qty_units": 27},
        {"line": 1, "sku_id": items[1]["sku_id"], "qty_units": 10},
        {"line": 2, "sku_id": None, "qty_units": 1}]})
    assert r.status_code == 200, r.text
    j = r.json()
    assert {x["name"]: x["units"] for x in j["stock_added"]} == {"Cola 2L": 27, "Iodised Salt 1kg": 10}
    mix = {x["category"]: x["share"] for x in j["category_mix"]}
    assert abs(sum(mix.values()) - 1) < 0.01 and mix["cold_drinks"] > 0.09  # kirana default 0.09 + this bill
    assert (await shop.post(f"/invoices/{inv_id}/apply", headers=T, json={})).status_code == 409
    assert (await shop.post(f"/invoices/{inv_id}/apply", headers=M, json={})).status_code == 404  # other shop


# ------------------------------------------------------------------ test top-up
async def test_topup_mints_and_caps(shop):
    r = await shop.post("/m/wallet/topup", headers=T, json={"amount_paise": 2_000_000})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["wallet"]["balance_paise"] == 2_000_000 and j["topup"]["tx"]["kind"] == "mint"
    assert j["en"] == "Test money — no real payment" and j["left_today_paise"] == 3_000_000
    r = await shop.post("/m/wallet/topup", headers=T, json={"amount_paise": 3_500_000})
    assert r.status_code == 400 and "limit" in r.json()["detail"]
    w = (await shop.get("/m/wallet", headers=T)).json()
    assert w["left_today_paise"] == 3_000_000 and len(w["topups"]) == 1 and w["paytm_checkout"] is False
    r = await shop.post("/m/wallet/paytm/initiate", headers=T, json={"amount_paise": 10_000})
    assert r.status_code == 503 and "not configured" in r.json()["detail"]
    txs = (await shop.get("/ops/txs", headers=O)).json()
    assert any(t["kind"] == "mint" for t in txs)


# ------------------------------------------------------------------ Paytm webhook
def _note(txn="TXN1", mid="TESTMID001", amount="250.00", status="TXN_SUCCESS", order="ORD1"):
    return {"MID": mid, "ORDERID": order, "TXNID": txn, "TXNAMOUNT": amount, "STATUS": status, "CURRENCY": "INR",
            "TXNDATE": "2026-12-26 10:15:22.0", "RESPCODE": "01", "RESPMSG": "Txn Success", "PAYMENTMODE": "UPI",
            "GATEWAYNAME": "PPBL", "BANKTXNID": "777001"}


async def test_webhook_auth_and_sales(shop, monkeypatch):
    assert (await shop.post("/ingest/paytm-webhook", data=_note())).status_code == 503  # nothing configured
    monkeypatch.setattr(data_settings, "paytm_webhook_secret", "s3cret")
    assert (await shop.post("/ingest/paytm-webhook", data=_note())).status_code == 401
    assert (await shop.post("/ingest/paytm-webhook", data=_note(),
                            headers={"X-Mohalla-Webhook-Secret": "nope"})).status_code == 401
    h = {"X-Mohalla-Webhook-Secret": "s3cret"}
    r = (await shop.post("/ingest/paytm-webhook", data=_note(), headers=h)).json()
    assert r["ok"] and r["kind"] == "ignored" and "unknown MID" in r["reason"]
    assert (await shop.put("/m/paytm-link", headers=T, json={"mid": "TESTMID001"})).status_code == 200
    assert (await shop.put("/m/paytm-link", headers=M, json={"mid": "TESTMID001"})).status_code == 409
    r = (await shop.post("/ingest/paytm-webhook", data=_note(txn="TXN2"), headers=h)).json()
    assert r["kind"] == "sale" and r["day"] == "2026-12-26" and r["amount_paise"] == 25_000
    r = (await shop.post("/ingest/paytm-webhook", json=_note(txn="TXN3", amount="100.50"), headers=h)).json()
    assert r["kind"] == "sale"
    assert (await shop.post("/ingest/paytm-webhook", data=_note(txn="TXN2"), headers=h)).json()["duplicate"]
    r = (await shop.post("/ingest/paytm-webhook", data=_note(txn="TXN4", status="TXN_FAILURE"), headers=h)).json()
    assert r["kind"] == "ignored"
    s = (await shop.get("/m/sales", headers=T)).json()
    assert {d["day"]: d["amount_paise"] for d in s["days"]} == {"2026-12-26": 35_050}


async def test_webhook_checksum(shop, monkeypatch):
    key = "TESTKEY123456789"  # 16 chars like a Paytm merchant key
    monkeypatch.setattr(data_settings, "paytm_merchant_key", key)
    await shop.put("/m/paytm-link", headers=T, json={"mid": "TESTMID001"})
    p = _note(txn="TXN9")
    good = {**p, "CHECKSUMHASH": paytm.generate_signature(p, key)}
    assert paytm.verify_signature(dict(good), key, good["CHECKSUMHASH"])
    bad = {**good, "TXNAMOUNT": "9999.00"}
    assert (await shop.post("/ingest/paytm-webhook", data=bad)).status_code == 401
    assert (await shop.post("/ingest/paytm-webhook", data=p)).status_code == 401  # no checksum
    r = await shop.post("/ingest/paytm-webhook", data=good)
    assert r.status_code == 200 and r.json()["auth"] == "checksum" and r.json()["kind"] == "sale"
    # the JSON-body form: signature over the raw body string
    assert paytm.verify_signature('{"a":1}', key, paytm.generate_signature('{"a":1}', key))


async def test_webhook_completes_staging_topup(shop, monkeypatch):
    from app.core import clock
    from app.models_data import WalletTopup

    monkeypatch.setattr(data_settings, "paytm_webhook_secret", "s3cret")
    async with SessionLocal() as s:
        s.add(WalletTopup(merchant_id=SHOP_ID, amount_paise=10_000, source="paytm_staging", status="pending",
                          order_id="MOHTOPTEST1", created_at=clock.now()))
        await s.commit()
    r = (await shop.post("/ingest/paytm-webhook", data=_note(txn="TXN20", amount="100.00", order="MOHTOPTEST1"),
                         headers={"X-Mohalla-Webhook-Secret": "s3cret"})).json()
    assert r["kind"] == "topup" and r["tx"]["kind"] == "mint"
    w = (await shop.get("/m/wallet", headers=T)).json()
    assert w["balance_paise"] == 10_000 and w["topups"][0]["status"] == "done"
