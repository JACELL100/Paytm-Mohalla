"""Delivery QR on the DeliveryLedger contract (docs/API_CONTRACT.md "Delivery QR (on-chain)").

distributor raises a voucher (issue_voucher tx, after the shop's register_id tx if needed)
  -> shop scans (verify only) -> shop decides (record_decision tx;
     received: also MohallaPools.confirmDelivery + EAS attestation + trust, via pools.confirm_delivery;
     partial / not_received: an ops `issues` row, no release, no calls).
The API never waits on the chain: every on-chain step is an outbox row (CHAIN_MODE=off simulates them).
"""

from __future__ import annotations

import asyncio
import logging
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..chain import ledger, wallets
from ..chain.config import easscan_url, explorer_address, explorer_tx, pools_address
from ..chain.outbox import new_tx, tx_ref
from ..core import clock
from ..core.auth import CurrentUser
from ..core.config import settings
from ..models import ChainTx, Delivery, Issue, Merchant, Pool, PoolCommitment
from ..models_delivery import DeliveryVoucher, MerchantIdentity
from . import cache, nudges, pools, trust

log = logging.getLogger("mohalla.delivery")
DONE = ("received", "partial", "not_received")
NOTE_MAX = 280


class VoucherError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def _err(status: int, code: str, message: str) -> VoucherError:
    return VoucherError(status, code, message)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _uuid(s) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(s))
    except ValueError:
        return None


# ------------------------------------------------------------------ identity
def _tx_ok_for(tx: ChainTx | None, kind: str, key: str, value: str) -> bool:
    """chain_txs is truncated by a demo reset, so an id may now point to an unrelated row: check it."""
    return tx is not None and tx.kind == kind and str((tx.ref or {}).get(key)) == value


async def ensure_identity(session: AsyncSession, merchant_id: uuid.UUID, wallet_index: int,
                          shop_name: str) -> tuple[MerchantIdentity, ChainTx | None]:
    """The shop's identity row, queueing `register_id` when it isn't registered (or its tx failed / vanished).
    Returns (identity, tx to depend on or None)."""
    wallet = wallets.address(wallet_index)
    now = clock.now()
    row = await session.get(MerchantIdentity, merchant_id)
    if row is not None and row.wallet_address == wallet:
        if row.status == "registered":
            return row, None
        tx = await session.get(ChainTx, row.tx_id) if row.tx_id else None
        if _tx_ok_for(tx, "register_id", "merchant_id", str(merchant_id)) and tx.status != "failed":
            _sync_identity(row, tx)
            return row, (None if row.status == "registered" else tx)
    name = (shop_name or "Mohalla shop").strip()[:160].encode("utf-8")[:160].decode("utf-8", "ignore") or "Mohalla shop"
    if row is None:
        row = MerchantIdentity(merchant_id=merchant_id, created_at=now)
        session.add(row)
    row.wallet_address, row.merchant_id_hex, row.shop_name = wallet, ledger.uuid_bytes32(merchant_id), name
    row.status, row.updated_at, row.tx_hash = "pending", now, None
    tx = new_tx("register_id", {"merchant_id": str(merchant_id), "wallet": wallet,
                                "merchant_id_hex": row.merchant_id_hex, "shop_name": name})
    session.add(tx)
    await session.flush()
    row.tx_id = tx.id
    return row, tx


def _sync_identity(row: MerchantIdentity, tx: ChainTx | None) -> None:
    if tx is None:
        return
    if tx.tx_hash and tx.status in ("sent", "confirmed", "simulated"):
        row.tx_hash = tx.tx_hash
    if tx.status in ("confirmed", "simulated") and row.status != "registered":
        row.status, row.attested_at = "registered", tx.updated_at or clock.now()
    elif tx.status == "failed":
        row.status = "failed"


def identity_dict(row: MerchantIdentity | None, tx: ChainTx | None, fallback: dict | None = None) -> dict:
    if row is None:
        f = fallback or {}
        return {"merchant_id": f.get("merchant_id"), "merchant_id_hex": f.get("merchant_id_hex"),
                "shop_name": f.get("shop_name"), "wallet": f.get("wallet"), "registered": False, "tx": None,
                "explorer_url": None}
    ok = _tx_ok_for(tx, "register_id", "merchant_id", str(row.merchant_id))
    ref = tx_ref(tx) if ok else _stored_ref("register_id", row.tx_hash)
    return {"merchant_id": str(row.merchant_id), "merchant_id_hex": row.merchant_id_hex, "shop_name": row.shop_name,
            "wallet": row.wallet_address,
            "registered": row.status == "registered" or (ok and tx.status in ("sent", "confirmed", "simulated")),
            "tx": ref, "explorer_url": explorer_tx(row.tx_hash) if row.tx_hash else None}


async def my_identity(session: AsyncSession, m: Merchant) -> dict:
    row, _ = await ensure_identity(session, m.id, m.wallet_index, m.name)
    tx = await session.get(ChainTx, row.tx_id) if row.tx_id else None
    _sync_identity(row, tx if _tx_ok_for(tx, "register_id", "merchant_id", str(m.id)) else None)
    out = identity_dict(row, tx)
    await session.commit()
    return out


# ------------------------------------------------------------------ serialization
def _stored_ref(kind: str, h: str | None) -> dict | None:
    """TxRef rebuilt from a stored hash when the chain_txs row is gone (demo reset)."""
    if not h:
        return None
    sim = settings.chain_mode == "off"
    return {"id": "", "kind": kind, "status": "simulated" if sim else "confirmed", "tx_hash": h,
            "explorer_url": None if sim else explorer_tx(h), "created_at": None}


def _status(v: DeliveryVoucher) -> str:
    if v.status == "issued" and clock.now() > _aware(v.expires_at):
        return "expired"
    return v.status


async def _load_txs(session: AsyncSession, vs: list[DeliveryVoucher], idents: dict) -> dict[int, ChainTx]:
    ids = {i for v in vs for i in (v.issue_tx_id, v.decision_tx_id, v.release_tx_id, v.cancel_tx_id) if i}
    ids |= {r.tx_id for r in idents.values() if r and r.tx_id}
    if not ids:
        return {}
    return {t.id: t for t in (await session.execute(select(ChainTx).where(ChainTx.id.in_(list(ids))))).scalars()}


def _voucher_tx(v: DeliveryVoucher, txs: dict, which: str) -> dict | None:
    tid = getattr(v, f"{which}_tx_id")
    tx = txs.get(tid) if tid else None
    kind = {"issue": "issue_voucher", "decision": "record_decision", "cancel": "cancel_voucher", "release": "deliver"}[which]
    if which == "release":
        ok = tx is not None and tx.kind == "deliver" and (tx.ref or {}).get("pool_id") == str(v.pool_id) \
            and (tx.ref or {}).get("merchant_id") == str(v.merchant_id)
    else:
        ok = _tx_ok_for(tx, kind, "voucher_hash", v.voucher_hash)
    stored_attr = f"{which}_tx_hash"
    if ok:
        if tx.tx_hash and tx.status in ("sent", "confirmed", "simulated") and hasattr(v, stored_attr) \
                and getattr(v, stored_attr) != tx.tx_hash:
            setattr(v, stored_attr, tx.tx_hash)  # survives a demo reset (caller commits)
        return tx_ref(tx)
    return _stored_ref(kind, getattr(v, stored_attr, None))


def contracts_dict() -> dict:
    return {"network": settings.chain_mode, "chain_id": ledger.chain_id(), "delivery_ledger": ledger.ledger_address(),
            "pools": pools_address()}


async def serialize(session: AsyncSession, vs: list[DeliveryVoucher], viewer: str = "private") -> list[dict]:
    if not vs:
        return []
    st = await cache.static(session)
    pool_rows = {p.id: p for p in (await session.execute(
        select(Pool).where(Pool.id.in_(list({v.pool_id for v in vs}))))).scalars()}
    idents = {r.merchant_id: r for r in (await session.execute(select(MerchantIdentity).where(
        MerchantIdentity.merchant_id.in_(list({v.merchant_id for v in vs}))))).scalars()}
    txs = await _load_txs(session, vs, idents)
    c = contracts_dict()
    out = []
    for v in vs:
        p = pool_rows.get(v.pool_id)
        sku = st.skus.get(v.sku_id)
        dist = st.distributors.get(v.distributor_id)
        mi = st.merchants.get(v.merchant_id)
        ident = idents.get(v.merchant_id)
        if ident is not None:
            itx = txs.get(ident.tx_id)
            _sync_identity(ident, itx if _tx_ok_for(itx, "register_id", "merchant_id", str(v.merchant_id)) else None)
        idd = identity_dict(ident, txs.get(ident.tx_id) if ident else None,
                            {"merchant_id": str(v.merchant_id), "merchant_id_hex": ledger.uuid_bytes32(v.merchant_id),
                             "shop_name": mi.name if mi else None, "wallet": v.merchant_wallet})
        refs = {w: _voucher_tx(v, txs, w) for w in ("issue", "decision", "release", "cancel")}
        sku_d = {"id": str(v.sku_id), "name": sku.name if sku else "", "name_hi": sku.name_hi if sku else "",
                 "emoji": sku.emoji if sku else "", "case_size": sku.case_size if sku else 0}
        d = {
            "id": str(v.id), "voucher_hash": v.voucher_hash, "qr_url": ledger.qr_url(v.voucher_hash),
            "status": _status(v), "decision": v.status if v.status in DONE else None,
            "cases": v.cases, "cases_received": v.cases_received, "amount_paise": int(v.amount_paise),
            "note_hash": v.note_hash, "issued_at": clock.iso(v.issued_at), "expires_at": clock.iso(v.expires_at),
            "decided_at": clock.iso(v.decided_at),
            "issue_tx": refs["issue"], "decision_tx": refs["decision"], "release_tx": refs["release"],
            "explorer_urls": {"issue_tx": (refs["issue"] or {}).get("explorer_url"),
                              "decision_tx": (refs["decision"] or {}).get("explorer_url"),
                              "release_tx": (refs["release"] or {}).get("explorer_url"),
                              "delivery_ledger": explorer_address(c["delivery_ledger"]),
                              "pools": explorer_address(c["pools"])},
            "contracts": c,
        }
        pool_d = {"id": str(v.pool_id), "chain_pool_id": v.chain_pool_id, "status": p.status if p else "unknown"}
        if viewer == "public":
            d.update({"valid": not (refs["issue"] and refs["issue"]["status"] == "failed"),
                      "sku": sku_d, "pool": pool_d,
                      "shop": {"merchant_id": str(v.merchant_id), "merchant_id_hex": idd["merchant_id_hex"],
                               "shop_name": idd["shop_name"] or (mi.name if mi else ""),
                               "area_name": mi.area_name if mi else "", "wallet": v.merchant_wallet,
                               "identity_registered": idd["registered"]},
                      "distributor": {"name": dist.name if dist else "", "wallet": v.distributor_wallet},
                      "on_chain": None})
        else:
            d.update({"pool": {**pool_d, "delivery_deadline": clock.iso(p.delivery_deadline) if p else None,
                               "sku": sku_d},
                      "merchant": {"id": str(v.merchant_id), "shop_name": mi.name if mi else idd["shop_name"],
                                   "area_name": mi.area_name if mi else ""},
                      "distributor": {"id": str(v.distributor_id), "name": dist.name if dist else "",
                                      "wallet": v.distributor_wallet},
                      "identity": idd, "note": v.note, "cancel_tx": refs["cancel"],
                      "issue_id": str(v.issue_id) if v.issue_id else None})
        out.append(d)
    return out


async def one(session: AsyncSession, v: DeliveryVoucher, viewer: str = "private") -> dict:
    return (await serialize(session, [v], viewer))[0]


# ------------------------------------------------------------------ distributor
async def _pool_for(session: AsyncSession, user: CurrentUser, pool_id) -> Pool:
    from .live import visible

    pid = _uuid(pool_id)
    p = await session.get(Pool, pid) if pid else None
    if p is None or not visible(p):
        raise _err(404, "not_found", "Pool not found")
    if user.role == "distributor" and user.distributor and p.distributor_id != user.distributor.id:
        raise _err(403, "not_your_pool", "Not your pool")
    return p


async def issue(session: AsyncSession, user: CurrentUser, pool_id, merchant_id) -> DeliveryVoucher:
    """Raise (or return the active) voucher for one shop in a funded pool. Commits."""
    p = await _pool_for(session, user, pool_id)
    mid = _uuid(merchant_id)
    c = await session.get(PoolCommitment, (p.id, mid)) if mid else None
    if c is None:
        raise _err(404, "not_found", "This shop isn't a member of this pool")
    d = await session.get(Delivery, (p.id, mid))
    if (d is not None and d.status != "pending") or c.status != "committed":
        raise _err(409, "delivery_closed", f"Delivery already {d.status if d and d.status != 'pending' else c.status}")
    if p.status != "funded" or d is None:
        raise _err(409, "pool_not_funded", "The pool isn't funded yet, so there is nothing to deliver")
    async with pools.POOL_LOCK:
        now = clock.now()
        active = (await session.execute(select(DeliveryVoucher).where(
            DeliveryVoucher.pool_id == p.id, DeliveryVoucher.merchant_id == mid, DeliveryVoucher.status == "issued",
            DeliveryVoucher.expires_at > now).order_by(DeliveryVoucher.created_at.desc()).limit(1))).scalars().first()
        if active is not None:
            return active
        st = await cache.static(session)
        m, dist = st.merchants[mid], st.distributors[p.distributor_id]
        ident, id_tx = await ensure_identity(session, mid, m.wallet_index, m.name)
        merchant_wallet = wallets.address(m.wallet_index)
        dist_wallet = wallets.address(dist.wallet_index)  # signer (the payout address may be the distributor's own)
        vid = uuid.uuid4()
        salt = "0x" + os.urandom(32).hex()
        exp_unix = ledger.real_expiry()
        vh = ledger.voucher_hash(voucher_id=ledger.uuid_bytes32(vid), pool_id=p.chain_id_hex, merchant=merchant_wallet,
                                 distributor=dist_wallet, cases=c.cases, amount=c.amount_paise, expires_at=exp_unix,
                                 salt=salt)
        tx = new_tx("issue_voucher", {
            "voucher_hash": vh, "voucher_id": ledger.uuid_bytes32(vid), "pool_id": str(p.id),
            "pool_id_hex": p.chain_id_hex, "merchant_id": str(mid), "merchant": merchant_wallet,
            "distributor": dist_wallet, "distributor_wallet_index": dist.wallet_index, "cases": c.cases,
            "amount_paise": int(c.amount_paise), "expires_at": exp_unix, "salt": salt},
            depends_on=id_tx.id if id_tx is not None else None)
        session.add(tx)
        await session.flush()
        v = DeliveryVoucher(
            id=vid, voucher_hash=vh, pool_id=p.id, merchant_id=mid, distributor_id=p.distributor_id, sku_id=p.sku_id,
            chain_pool_id=p.chain_id_hex, merchant_wallet=merchant_wallet, distributor_wallet=dist_wallet,
            distributor_wallet_index=dist.wallet_index, cases=c.cases, amount_paise=int(c.amount_paise), salt=salt,
            expires_at_unix=exp_unix, issued_at=now,
            expires_at=now + timedelta(hours=ledger.delivery_settings.delivery_qr_ttl_hours),
            status="issued", issue_tx_id=tx.id, created_at=now, updated_at=now)
        session.add(v)
        await session.commit()
        return v


async def _by_hash(session: AsyncSession, vh: str, for_update: bool = False) -> DeliveryVoucher | None:
    q = select(DeliveryVoucher).where(DeliveryVoucher.voucher_hash == vh)
    if for_update and not settings.is_sqlite:
        q = q.with_for_update()
    return (await session.execute(q.execution_options(populate_existing=True))).scalars().first()


async def cancel(session: AsyncSession, user: CurrentUser, voucher_hash: str) -> DeliveryVoucher:
    vh = ledger.parse_qr(voucher_hash)
    if not vh:
        raise _err(400, "not_mohalla_qr", "This is not a Mohalla delivery QR")
    async with pools.POOL_LOCK:
        v = await _by_hash(session, vh, for_update=True)
        if v is None:
            raise _err(404, "unknown_voucher", "No such delivery QR")
        if user.role == "distributor" and user.distributor and v.distributor_id != user.distributor.id:
            raise _err(403, "not_your_pool", "Not your pool")
        if v.status != "issued":
            raise _err(409, "already_used" if v.status in DONE else "cancelled", f"This QR is already {v.status}")
        tx = new_tx("cancel_voucher", {"voucher_hash": vh, "pool_id": str(v.pool_id),
                                       "distributor_wallet_index": v.distributor_wallet_index},
                    depends_on=v.issue_tx_id)
        session.add(tx)
        await session.flush()
        v.status, v.cancel_tx_id, v.updated_at = "cancelled", tx.id, clock.now()
        await session.commit()
        return v


async def list_for(session: AsyncSession, *, distributor_id=None, merchant_id=None, pool_id=None,
                   status: str | None = None, pending_only: bool = False, limit: int = 100) -> list[DeliveryVoucher]:
    q = select(DeliveryVoucher)
    if distributor_id is not None:
        q = q.where(DeliveryVoucher.distributor_id == distributor_id)
    if merchant_id is not None:
        q = q.where(DeliveryVoucher.merchant_id == merchant_id)
    if pool_id is not None:
        q = q.where(DeliveryVoucher.pool_id == pool_id)
    now = clock.now()
    if pending_only or status in ("issued", "expired"):
        q = q.where(DeliveryVoucher.status == "issued")
        q = q.where(DeliveryVoucher.expires_at > now if (pending_only or status == "issued")
                    else DeliveryVoucher.expires_at <= now)
    elif status:
        q = q.where(DeliveryVoucher.status == status)
    if pending_only:
        q = q.join(Delivery, and_(Delivery.pool_id == DeliveryVoucher.pool_id,
                                  Delivery.merchant_id == DeliveryVoucher.merchant_id)).where(Delivery.status == "pending")
    return list((await session.execute(q.order_by(DeliveryVoucher.created_at.desc()).limit(limit))).scalars())


# ------------------------------------------------------------------ merchant: scan + decide
async def _on_chain(vh: str) -> dict | None:
    try:
        return await asyncio.wait_for(asyncio.to_thread(ledger.read_voucher, vh), timeout=5)
    except Exception as e:  # noqa: BLE001  (RPC hiccup: fall back to the outbox status)
        log.info("ledger read failed for %s: %s", vh, e)
        return None


async def check(session: AsyncSession, m: Merchant, qr: str, for_update: bool = False) -> tuple[DeliveryVoucher, dict]:
    """Every scan/decide check. Returns (voucher, checks)."""
    vh = ledger.parse_qr(qr)
    if not vh:
        raise _err(400, "not_mohalla_qr", "This is not a Mohalla delivery QR")
    v = await _by_hash(session, vh, for_update)
    if v is None:
        raise _err(404, "unknown_voucher", "This QR isn't a delivery QR issued by Mohalla (forged or altered)")
    if v.merchant_id != m.id:
        raise _err(403, "wrong_shop", "This QR is for a different shop")
    if v.status == "cancelled":
        raise _err(409, "cancelled", "The distributor cancelled this QR. Ask for a fresh one.")
    if v.status in DONE:
        raise _err(409, "already_used", "This QR was already used")
    now = clock.now()
    if now > _aware(v.expires_at):
        raise _err(410, "expired", "This QR has expired. Ask the distributor for a fresh one.")
    d = await session.get(Delivery, (v.pool_id, v.merchant_id))
    if d is not None and d.status != "pending":
        raise _err(409, "delivery_closed", f"This delivery is already {d.status}")
    p = await session.get(Pool, v.pool_id)
    if p is None or p.status != "funded" or d is None:
        raise _err(409, "pool_not_funded", "This pool isn't funded")
    itx = await session.get(ChainTx, v.issue_tx_id) if v.issue_tx_id else None
    itx = itx if _tx_ok_for(itx, "issue_voucher", "voucher_hash", vh) else None
    if itx is not None and itx.status == "failed":
        raise _err(409, "chain_failed", "This QR couldn't be recorded on-chain. Ask the distributor for a fresh one.")
    if settings.chain_mode == "off":
        on_chain = "simulated"
    else:
        oc = await _on_chain(vh)
        if oc and oc["status"] == "issued":
            on_chain = "confirmed"
        elif oc and oc["status"] == "decided":
            raise _err(409, "already_used", "This QR was already used")
        elif oc and oc["status"] == "cancelled":
            raise _err(409, "cancelled", "The distributor cancelled this QR. Ask for a fresh one.")
        else:  # not mined yet (or RPC down): the decision is queued after the issue tx by the same relayer
            on_chain = "confirmed" if (itx is not None and itx.status == "confirmed" and oc is None) else "pending"
    return v, {"on_chain": on_chain, "bound_to_you": True, "not_expired": True, "unused": True, "pool_funded": True,
               "expires_in_seconds": int((_aware(v.expires_at) - now).total_seconds())}


async def scan(session: AsyncSession, m: Merchant, qr: str) -> dict:
    v, checks = await check(session, m, qr)
    out = {"voucher": await one(session, v), "checks": checks, "can_decide": True}
    await session.commit()  # stored tx hashes only
    return out


async def decide(session: AsyncSession, m: Merchant, qr: str, decision: str, cases_received: int | None,
                 note: str | None) -> dict:
    if decision not in ledger.DECISIONS:
        raise _err(422, "bad_decision", "decision must be received, partial or not_received")
    note = (note or "").strip()[:NOTE_MAX] or None
    async with pools.POOL_LOCK:
        v, _checks = await check(session, m, qr, for_update=True)
        if decision == "received":
            got = v.cases
        elif decision == "not_received":
            got = 0
        else:
            if cases_received is None or not (1 <= cases_received < v.cases):
                raise _err(422, "bad_decision", f"For a partial delivery, cases received must be 1 to {v.cases - 1}")
            got = int(cases_received)
        nh = ledger.note_hash(note)
        dtx = new_tx("record_decision", {"voucher_hash": v.voucher_hash, "pool_id": str(v.pool_id),
                                         "merchant_id": str(m.id), "merchant_wallet_index": m.wallet_index,
                                         "decision": ledger.DECISIONS[decision], "cases_received": got,
                                         "note_hash": nh}, depends_on=v.issue_tx_id)
        session.add(dtx)
        await session.flush()
        now = clock.now()
        v.status, v.cases_received, v.note, v.note_hash = decision, got, note, nh
        v.decided_at, v.decision_tx_id, v.updated_at = now, dtx.id, now
        views = await pools.load_views(session, Pool.id == v.pool_id, m.id, for_update=True, refresh=True)
        pv = views[0]
        st = await cache.static(session)
        res, score_delta, issue_row = None, None, None
        if decision == "received":
            res = await pools.confirm_delivery(session, pv.pool, m, members=pv.members)
            res["delivery"].qr_nonce = secrets.token_hex(8)
            v.release_tx_id = res["tx"].id
            score, delta = await trust.refresh(session, m)
            score_delta = {"score": score, "delta": delta}
            sku = st.skus[pv.pool.sku_id]
            hi, en = nudges.delivery_text(m, sku.name, sku.name_hi, res["commitment"].cases, res["payout_paise"],
                                          score, delta)
            await nudges.create(session, m, "delivery", hi, en, pv.pool.id, llm_ok=False)
        else:
            sku = st.skus[pv.pool.sku_id]
            dist = st.distributors[pv.pool.distributor_id]
            kind = "short_stock" if decision == "partial" else "cannot_deliver"
            issue_row = Issue(
                pool_id=v.pool_id, distributor_id=v.distributor_id, kind=kind,
                note=(note or f"Shop reported {decision.replace('_', ' ')}: {got} of {v.cases} cases")[:500], eta=None,
                context={"source": "delivery_qr", "voucher_hash": v.voucher_hash, "merchant_id": str(m.id),
                         "shop_name": m.name, "decision": decision, "cases": v.cases, "cases_received": got,
                         "sku": sku.name, "sku_hi": sku.name_hi, "distributor": dist.name, "pool_id": str(v.pool_id)},
                responses={}, created_at=_utcnow())
            session.add(issue_row)
            await session.flush()
            v.issue_id = issue_row.id
            cache.bump()
        await session.commit()
        await session.refresh(dtx)
    vd = await one(session, v)
    return {"voucher": vd, "pool": pools.serialize_view(pv, st, viewer=True), "decision_tx": tx_ref(dtx),
            "release_tx": tx_ref(res["tx"]) if res else None,
            "payout_paise": res["payout_paise"] if res else None, "fee_paise": res["fee_paise"] if res else None,
            "attestation_url": easscan_url(res["delivery"].attestation_uid) if res else None,
            "trust": score_delta, "issue": {"id": str(issue_row.id), "kind": issue_row.kind} if issue_row else None}


# ------------------------------------------------------------------ public
async def verify(session: AsyncSession, voucher_hash: str) -> dict:
    vh = ledger.parse_qr(voucher_hash)
    if not vh:
        raise _err(400, "not_mohalla_qr", "This is not a Mohalla delivery QR")
    v = await _by_hash(session, vh)
    if v is None:
        raise _err(404, "unknown_voucher", "No delivery QR with this hash was ever issued by Mohalla")
    d = await one(session, v, viewer="public")
    oc = await _on_chain(vh) if settings.chain_mode != "off" else None
    if oc:
        d["on_chain"] = {k: oc[k] for k in ("status", "decision", "cases_received", "merchant", "distributor")}
    await session.commit()
    return d
