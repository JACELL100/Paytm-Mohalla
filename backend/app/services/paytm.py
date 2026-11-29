"""Money in: test top-ups (no real payment) and the Paytm payment gateway (staging).

Checksum = Paytm's published scheme (github.com/paytm/Paytm_Python_Checksum, PaytmChecksum.py):
    string = values of the params sorted by key, joined by "|" (None / "null" -> "")   [or the raw JSON body]
    hash   = sha256_hex(string + "|" + salt) + salt                                    (salt = 4 random chars)
    CHECKSUMHASH = base64(AES-128/256-CBC(PKCS#7 pad(hash), key = merchant key, iv = "@@@@&&&&####$$$$"))
Verify: decrypt, salt = last 4 chars, recompute, compare.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import secrets
import string
from datetime import datetime

import httpx
from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..chain.outbox import enqueue, tx_ref
from ..core import clock
from ..core.config_data import data_settings
from ..models import ChainTx, Merchant
from ..models_data import MerchantPaytmLink, PaytmPayment, WalletTopup
from . import sales
from .common import fmt_inr

log = logging.getLogger("mohalla.paytm")
IV = b"@@@@&&&&####$$$$"
TEST_MONEY_LABEL = {"en": "Test money — no real payment", "hi": "टेस्ट पैसे — कोई असली भुगतान नहीं"}


# ------------------------------------------------------------------ checksum (Paytm scheme)
def _aes(key: str):
    from Crypto.Cipher import AES  # pycryptodome (already a web3 dependency)

    return AES.new(key.encode(), AES.MODE_CBC, IV)


def _pad(s: str) -> bytes:
    b = s.encode()
    n = 16 - len(b) % 16
    return b + bytes([n]) * n


def params_string(params: dict) -> str:
    vals = []
    for k in sorted(params):
        if k == "CHECKSUMHASH":
            continue
        v = params[k]
        v = "" if v is None or str(v).lower() == "null" else str(v)
        vals.append(v)
    return "|".join(vals)


def _hash(s: str, salt: str) -> str:
    return hashlib.sha256(f"{s}|{salt}".encode()).hexdigest() + salt


def generate_signature(params: dict | str, key: str, salt: str | None = None) -> str:
    s = params if isinstance(params, str) else params_string(params)
    salt = salt or "".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(4))
    return base64.b64encode(_aes(key).encrypt(_pad(_hash(s, salt)))).decode()


def verify_signature(params: dict | str, key: str, checksum: str) -> bool:
    try:
        raw = _aes(key).decrypt(base64.b64decode(checksum))
        raw = raw[: -raw[-1]].decode()
    except Exception:  # noqa: BLE001 - malformed checksum
        return False
    s = params if isinstance(params, str) else params_string(params)
    return hmac.compare_digest(raw, _hash(s, raw[-4:]))


# ------------------------------------------------------------------ test top-up
async def topped_up_today(session: AsyncSession, merchant_id) -> int:
    start = datetime.combine(clock.today(), datetime.min.time(), tzinfo=clock.IST)
    v = (await session.execute(select(func.coalesce(func.sum(WalletTopup.amount_paise), 0))
                               .where(WalletTopup.merchant_id == merchant_id, WalletTopup.status == "done",
                                      WalletTopup.created_at >= start))).scalar_one()
    return int(v or 0)


async def _credit(session: AsyncSession, m: Merchant, t: WalletTopup) -> ChainTx:
    """Wallet balance + tINR mint for a completed top-up (caller commits)."""
    m.wallet_balance_paise = int(m.wallet_balance_paise) + int(t.amount_paise)
    tx = await enqueue(session, "mint", {"wallet_index": m.wallet_index, "to": m.wallet_address,
                                         "amount_paise": int(t.amount_paise), "merchant_id": str(m.id),
                                         "topup_id": str(t.id), "purpose": t.source}, flush=True)
    t.chain_tx_id = tx.id
    t.status, t.completed_at = "done", clock.now()
    return tx


def topup_dict(t: WalletTopup, tx: ChainTx | None = None) -> dict:
    return {"id": str(t.id), "amount_paise": int(t.amount_paise), "source": t.source, "status": t.status,
            "order_id": t.order_id, "created_at": clock.iso(t.created_at), "label": TEST_MONEY_LABEL["en"],
            "label_hi": TEST_MONEY_LABEL["hi"], "tx": tx_ref(tx) if tx else None}


async def test_topup(session: AsyncSession, m: Merchant, amount_paise: int) -> dict:
    cap = data_settings.topup_daily_cap_paise
    used = await topped_up_today(session, m.id)
    if amount_paise > cap - used:
        left = max(0, cap - used)
        raise HTTPException(400, f"Daily test top-up limit is {fmt_inr(cap)}; {fmt_inr(left)} left today")
    t = WalletTopup(merchant_id=m.id, amount_paise=amount_paise, source="test", status="pending",
                    created_at=clock.now())
    session.add(t)
    await session.flush()
    tx = await _credit(session, m, t)
    await session.commit()
    return {"topup": topup_dict(t, tx), "wallet": {"balance_paise": int(m.wallet_balance_paise)},
            "left_today_paise": max(0, cap - used - amount_paise), **TEST_MONEY_LABEL}


async def wallet_overview(session: AsyncSession, m: Merchant) -> dict:
    rows = (await session.execute(select(WalletTopup).where(WalletTopup.merchant_id == m.id)
                                  .order_by(WalletTopup.created_at.desc()).limit(10))).scalars().all()
    txs = {}
    ids = [r.chain_tx_id for r in rows if r.chain_tx_id]
    if ids:
        txs = {t.id: t for t in (await session.execute(select(ChainTx).where(ChainTx.id.in_(ids)))).scalars()}
    used = await topped_up_today(session, m.id)
    link = (await session.execute(select(MerchantPaytmLink).where(MerchantPaytmLink.merchant_id == m.id))).scalars().first()
    return {"balance_paise": int(m.wallet_balance_paise), "daily_cap_paise": data_settings.topup_daily_cap_paise,
            "left_today_paise": max(0, data_settings.topup_daily_cap_paise - used),
            "topups": [topup_dict(r, txs.get(r.chain_tx_id)) for r in rows],
            "paytm_checkout": data_settings.paytm_configured, "paytm_mid": link.mid if link else None,
            **TEST_MONEY_LABEL}


# ------------------------------------------------------------------ Paytm staging checkout
async def initiate_checkout(session: AsyncSession, m: Merchant, amount_paise: int) -> dict:
    ds = data_settings
    if not ds.paytm_configured:
        raise HTTPException(503, "Paytm staging checkout is not configured (set PAYTM_MID and PAYTM_MERCHANT_KEY). "
                                 "Use the test top-up instead.")
    if amount_paise > ds.topup_daily_cap_paise - await topped_up_today(session, m.id):
        raise HTTPException(400, f"Daily top-up limit is {fmt_inr(ds.topup_daily_cap_paise)}")
    order_id = f"MOHTOP{clock.now():%y%m%d%H%M%S}{secrets.token_hex(3).upper()}"
    body = {"requestType": "Payment", "mid": ds.paytm_mid, "websiteName": ds.paytm_website, "orderId": order_id,
            "txnAmount": {"value": f"{amount_paise / 100:.2f}", "currency": "INR"},
            "userInfo": {"custId": f"M{str(m.id).replace('-', '')[:20]}"}}
    if ds.paytm_callback_url:
        body["callbackUrl"] = ds.paytm_callback_url
    raw_body = json.dumps(body, separators=(",", ":"))
    payload = '{"body":' + raw_body + ',"head":{"signature":"' + generate_signature(raw_body, ds.paytm_merchant_key) + '"}}'
    url = f"{ds.paytm_host.rstrip('/')}/theia/api/v1/initiateTransaction?mid={ds.paytm_mid}&orderId={order_id}"
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.post(url, content=payload, headers={"Content-Type": "application/json"})
        j = r.json()
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, f"Paytm staging unreachable: {e}") from e
    token = ((j.get("body") or {}).get("txnToken"))
    if not token:
        msg = ((j.get("body") or {}).get("resultInfo") or {}).get("resultMsg") or "no txnToken"
        raise HTTPException(502, f"Paytm staging refused the order: {msg}")
    session.add(WalletTopup(merchant_id=m.id, amount_paise=amount_paise, source="paytm_staging", status="pending",
                            order_id=order_id, created_at=clock.now()))
    await session.commit()
    return {"order_id": order_id, "txn_token": token, "mid": ds.paytm_mid, "amount": f"{amount_paise / 100:.2f}",
            "host": ds.paytm_host, "show_payment_page_url":
                f"{ds.paytm_host.rstrip('/')}/theia/api/v1/showPaymentPage?mid={ds.paytm_mid}&orderId={order_id}",
            "test_upi_id": "7777777777@paytm", **TEST_MONEY_LABEL}


# ------------------------------------------------------------------ webhook
def check_webhook_auth(params: dict, secret_header: str | None) -> str:
    """Returns the auth mode used, or raises 401/503."""
    ds = data_settings
    if ds.paytm_merchant_key:
        cs = params.get("CHECKSUMHASH")
        if not cs or not verify_signature(params, ds.paytm_merchant_key, cs):
            raise HTTPException(401, "Invalid CHECKSUMHASH")
        return "checksum"
    if ds.paytm_webhook_secret:
        if not secret_header or not hmac.compare_digest(secret_header, ds.paytm_webhook_secret):
            raise HTTPException(401, "Missing or wrong X-Mohalla-Webhook-Secret")
        return "secret"
    raise HTTPException(503, "Webhook not configured: set PAYTM_MERCHANT_KEY (checksum) or PAYTM_WEBHOOK_SECRET")


def _txn_time(v: str | None) -> datetime:
    if v:
        for fmt in ("%Y-%m-%d %H:%M:%S.%f", "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S"):
            try:
                return datetime.strptime(v.strip()[:26], fmt).replace(tzinfo=clock.IST)
            except ValueError:
                continue
    return clock.now()


async def handle_webhook(session: AsyncSession, params: dict, auth_mode: str) -> dict:
    p = {k: ("" if v is None else str(v)) for k, v in params.items()}
    txn_id = p.get("TXNID") or p.get("txnId") or ""
    mid = p.get("MID") or p.get("mid") or ""
    order_id = p.get("ORDERID") or p.get("orderId") or ""
    status = (p.get("STATUS") or p.get("resultStatus") or "").upper()
    amount = sales_amount(p.get("TXNAMOUNT") or p.get("txnAmount"))
    if not txn_id or not mid:
        raise HTTPException(400, "MID and TXNID are required")
    if await session.get(PaytmPayment, txn_id):
        return {"ok": True, "duplicate": True, "txn_id": txn_id}
    ts = _txn_time(p.get("TXNDATE") or p.get("txnDate"))
    rec = PaytmPayment(txn_id=txn_id[:64], mid=mid[:40], order_id=order_id[:64] or None, amount_paise=amount or 0,
                       status=status[:24], txn_at=ts, raw={k: v for k, v in p.items() if k != "CHECKSUMHASH"},
                       kind="ignored", created_at=clock.now())
    out = {"ok": True, "txn_id": txn_id, "auth": auth_mode, "kind": "ignored"}
    if status != "TXN_SUCCESS" or not amount or amount <= 0:
        session.add(rec)
        await session.commit()
        return {**out, "reason": f"status {status or 'missing'}"}
    topup = (await session.execute(select(WalletTopup).where(WalletTopup.order_id == order_id))).scalars().first() \
        if order_id else None
    if topup and topup.status == "pending":
        m = await session.get(Merchant, topup.merchant_id)
        if amount != int(topup.amount_paise):
            topup.status = "failed"
            rec.kind, rec.merchant_id = "topup", m.id
            session.add(rec)
            await session.commit()
            return {**out, "kind": "topup", "reason": "amount mismatch"}
        session.add(rec)
        tx = await _credit(session, m, topup)
        rec.kind, rec.merchant_id = "topup", m.id
        await session.commit()
        return {**out, "kind": "topup", "merchant_id": str(m.id), "tx": tx_ref(tx)}
    link = await session.get(MerchantPaytmLink, mid)
    if not link:
        session.add(rec)
        await session.commit()
        return {**out, "reason": "unknown MID (link it with PUT /m/paytm-link)"}
    rec.kind, rec.merchant_id = "sale", link.merchant_id
    session.add(rec)
    await sales.add_payment(session, link.merchant_id, ts, amount, p.get("CUSTID") or p.get("BANKTXNID"))
    await session.commit()
    return {**out, "kind": "sale", "merchant_id": str(link.merchant_id), "day": ts.astimezone(clock.IST).date().isoformat(),
            "amount_paise": amount}


def sales_amount(v) -> int | None:
    try:
        return int(round(float(str(v).replace(",", "")) * 100)) if v not in (None, "") else None
    except ValueError:
        return None


async def link_mid(session: AsyncSession, m: Merchant, mid: str) -> dict:
    mid = mid.strip()
    existing = await session.get(MerchantPaytmLink, mid)
    if existing and existing.merchant_id != m.id:
        raise HTTPException(409, "This Paytm MID is linked to another shop")
    for old in (await session.execute(select(MerchantPaytmLink).where(MerchantPaytmLink.merchant_id == m.id))).scalars():
        if old.mid != mid:
            await session.delete(old)
    if not existing:
        session.add(MerchantPaytmLink(mid=mid, merchant_id=m.id, created_at=clock.now()))
    await session.commit()
    return {"mid": mid, "merchant_id": str(m.id)}
