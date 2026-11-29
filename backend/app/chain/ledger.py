"""DeliveryLedger: settings, voucher hashing, EIP-712 types, relayer handlers and on-chain reads.

The relayer (chain/relayer.py) calls `handle(client, kind, ref)` for the kinds in `KINDS`. Signatures are made at send
time with the signer's current DeliveryLedger nonce (max of on-chain `nonces(addr)` and a local in-flight counter),
exactly like the MohallaPools handlers. CHAIN_MODE=off never gets here: the outbox rows are simply simulated.
"""

from __future__ import annotations

import re
import time
import uuid
from functools import lru_cache

from eth_abi import encode
from eth_utils import keccak, to_checksum_address
from pydantic_settings import BaseSettings, SettingsConfigDict

from ..core.config import ENV_FILE, settings


class DeliverySettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, env_file_encoding="utf-8", extra="ignore")

    delivery_ledger_address: str | None = None  # else `deliveryLedger` from deployment.<mode>.json
    # QR = <app url>/v/<voucher_hash>. PUBLIC_APP_URL, else the first https origin in FRONTEND_ORIGIN, else Vercel
    public_app_url: str | None = None
    delivery_qr_ttl_hours: float = 24.0


DEFAULT_APP_URL = "https://paytm-mohalla.vercel.app"


delivery_settings = DeliverySettings()

KINDS = ("register_id", "issue_voucher", "record_decision", "cancel_voucher")
# measured on anvil: registerIdentity 118k, issueVoucher 204k, recordDecision 105k; on Sepolia (contracts/
# smoke_delivery.py): registerIdentity 464k, issueVoucher 717-815k, recordDecision 290k. Limits ~1.5x; unused gas
# is never charged.
GAS = {"register_id": 250_000, "issue_voucher": 400_000, "record_decision": 250_000, "cancel_voucher": 200_000}
# register_id: a 160-byte shop name costs ~4 more storage slots than the smoke test's short name -> 1M.
GAS_SEPOLIA = {"register_id": 1_000_000, "issue_voucher": 1_300_000, "record_decision": 600_000,
               "cancel_voucher": 400_000}

DECISIONS = {"received": 1, "partial": 2, "not_received": 3}
DECISION_NAMES = {v: k for k, v in DECISIONS.items()}
ONCHAIN_STATUS = {0: "none", 1: "issued", 2: "decided", 3: "cancelled"}
ZERO32 = "0x" + "00" * 32

ISSUE_TYPES = [{"name": "voucherHash", "type": "bytes32"}, {"name": "poolId", "type": "bytes32"},
               {"name": "merchant", "type": "address"}, {"name": "cases", "type": "uint32"},
               {"name": "expiresAt", "type": "uint64"}, {"name": "nonce", "type": "uint256"}]
DECISION_TYPES = [{"name": "voucherHash", "type": "bytes32"}, {"name": "decision", "type": "uint8"},
                  {"name": "casesReceived", "type": "uint32"}, {"name": "noteHash", "type": "bytes32"},
                  {"name": "nonce", "type": "uint256"}]
CANCEL_TYPES = [{"name": "voucherHash", "type": "bytes32"}, {"name": "nonce", "type": "uint256"}]

_HASH_RE = re.compile(r"(?:0x)?([0-9a-fA-F]{64})")
_URL_RE = re.compile(r"^https?://[^/\s]+(?:/[^\s?#]*)?/v/(?:0x)?([0-9a-fA-F]{64})/?(?:[?#]\S*)?$")


def gas_limit(kind: str) -> int:
    table = GAS_SEPOLIA if settings.chain_mode == "sepolia" else GAS
    return int(table[kind] * settings.gas_limit_multiplier)


# ------------------------------------------------------------------ addresses / urls
def ledger_address() -> str | None:
    if settings.chain_mode == "off":
        return None
    if delivery_settings.delivery_ledger_address:
        return to_checksum_address(delivery_settings.delivery_ledger_address)
    from .config import deployment

    addr = deployment().get("deliveryLedger")
    return to_checksum_address(addr) if addr else None


def app_url() -> str:
    """Base URL of the frontend that serves /v/<hash> (the public verification page)."""
    if delivery_settings.public_app_url and delivery_settings.public_app_url.strip():
        return delivery_settings.public_app_url.strip().rstrip("/")
    for o in (settings.frontend_origin or "").split(","):
        o = o.strip().rstrip("/")
        if o.startswith("https://"):
            return o
    return DEFAULT_APP_URL


def qr_url(voucher_hash: str) -> str:
    return f"{app_url()}/v/{voucher_hash}"


def parse_qr(payload: str | None) -> str | None:
    """`https://<host>/v/<hash>` or a bare 32-byte hex hash (0x optional, any case) -> lowercase 0x hash."""
    s = (payload or "").strip()
    if not s or len(s) > 400:
        return None
    m = _URL_RE.match(s)
    if m:
        return "0x" + m.group(1).lower()
    m = _HASH_RE.fullmatch(s)
    return "0x" + m.group(1).lower() if m else None


# ------------------------------------------------------------------ hashing
def uuid_bytes32(u) -> str:
    """Mohalla UUID -> bytes32 (16 uuid bytes, right-padded with zeros). Reversible: the first 32 hex chars."""
    return "0x" + uuid.UUID(str(u)).hex + "00" * 16


def _b32(h: str) -> bytes:
    b = bytes.fromhex(h.removeprefix("0x"))
    if len(b) != 32:
        raise ValueError("expected 32 bytes")
    return b


def voucher_hash(*, voucher_id: str, pool_id: str, merchant: str, distributor: str, cases: int, amount: int,
                 expires_at: int, salt: str) -> str:
    """keccak256(abi.encode(voucherId, poolId, merchant, distributor, cases, amount, expiresAt, salt)); matches
    DeliveryLedger.hashVoucher."""
    data = encode(["bytes32", "bytes32", "address", "address", "uint32", "uint256", "uint64", "bytes32"],
                  [_b32(voucher_id), _b32(pool_id), to_checksum_address(merchant), to_checksum_address(distributor),
                   int(cases), int(amount), int(expires_at), _b32(salt)])
    return "0x" + keccak(data).hex()


def note_hash(note: str | None) -> str:
    return "0x" + keccak(text=note).hex() if note else ZERO32


def real_expiry(ttl_hours: float | None = None) -> int:
    """On-chain expiry: real unix time (the demo clock may run weeks ahead of the chain)."""
    return int(time.time() + (ttl_hours if ttl_hours is not None else delivery_settings.delivery_qr_ttl_hours) * 3600)


# ------------------------------------------------------------------ relayer handlers
def _setup(c) -> None:
    """Attach the ledger contract + nonce tracker to the relayer's ChainClient (once)."""
    if getattr(c, "ledger", None) is not None:
        return
    from .config import abi

    addr = ledger_address()
    if not addr:
        raise RuntimeError("DeliveryLedger address not configured (DELIVERY_LEDGER_ADDRESS or deployment json)")
    c.ledger = c.w3.eth.contract(address=addr, abi=abi("DeliveryLedger"))
    c.ledger_domain = {"name": "MohallaDelivery", "version": "1", "chainId": c.chain_id, "verifyingContract": addr}
    c.ledger_nonce = {}


def forget_signer(c, addr: str | None) -> None:
    """A ledger tx signed by `addr` failed: re-read its nonce from the chain next time."""
    if addr and getattr(c, "ledger_nonce", None) is not None:
        c.ledger_nonce.pop(addr, None)


def _nonce(c, addr: str) -> int:
    onchain = c.ledger.functions.nonces(addr).call()
    n = max(onchain, c.ledger_nonce.get(addr, 0))
    c.ledger_nonce[addr] = n + 1
    return n


def _signed_send(c, signer_addr: str, build, kind: str):
    try:
        return c.send(build(), kind)
    except Exception:
        forget_signer(c, signer_addr)
        raise


def handle(c, kind: str, ref: dict):
    """Returns (tx_hash, extra, meta) like the other ChainClient handlers."""
    from . import wallets

    _setup(c)
    if kind == "register_id":
        fn = c.ledger.functions.registerIdentity(to_checksum_address(ref["wallet"]), _b32(ref["merchant_id_hex"]),
                                                 str(ref["shop_name"]))
        return c.send(fn, kind), [], {}
    if kind == "issue_voucher":
        acct = wallets.account(int(ref["distributor_wallet_index"]))
        if acct.address.lower() != str(ref["distributor"]).lower():
            raise RuntimeError("distributor wallet index doesn't match the voucher's distributor")
        vh = _b32(ref["voucher_hash"])
        nonce = _nonce(c, acct.address)
        sig = c.sign_typed(acct, c.ledger_domain, "IssueVoucher", ISSUE_TYPES, {
            "voucherHash": vh, "poolId": _b32(ref["pool_id_hex"]), "merchant": to_checksum_address(ref["merchant"]),
            "cases": int(ref["cases"]), "expiresAt": int(ref["expires_at"]), "nonce": nonce})
        v = (_b32(ref["voucher_id"]), _b32(ref["pool_id_hex"]), to_checksum_address(ref["merchant"]), acct.address,
             int(ref["cases"]), int(ref["amount_paise"]), int(ref["expires_at"]), _b32(ref["salt"]))
        h = _signed_send(c, acct.address, lambda: c.ledger.functions.issueVoucher(v, vh, sig), kind)
        return h, [], {"ledger_signer": acct.address}
    if kind == "record_decision":
        acct = wallets.account(int(ref["merchant_wallet_index"]))
        vh = _b32(ref["voucher_hash"])
        nonce = _nonce(c, acct.address)
        sig = c.sign_typed(acct, c.ledger_domain, "DeliveryDecision", DECISION_TYPES, {
            "voucherHash": vh, "decision": int(ref["decision"]), "casesReceived": int(ref["cases_received"]),
            "noteHash": _b32(ref["note_hash"]), "nonce": nonce})
        h = _signed_send(c, acct.address, lambda: c.ledger.functions.recordDecision(
            vh, int(ref["decision"]), int(ref["cases_received"]), _b32(ref["note_hash"]), sig), kind)
        return h, [], {"ledger_signer": acct.address}
    if kind == "cancel_voucher":
        acct = wallets.account(int(ref["distributor_wallet_index"]))
        vh = _b32(ref["voucher_hash"])
        nonce = _nonce(c, acct.address)
        sig = c.sign_typed(acct, c.ledger_domain, "CancelVoucher", CANCEL_TYPES, {"voucherHash": vh, "nonce": nonce})
        h = _signed_send(c, acct.address, lambda: c.ledger.functions.cancelVoucher(vh, sig), kind)
        return h, [], {"ledger_signer": acct.address}
    raise RuntimeError(f"unknown ledger kind {kind}")


# ------------------------------------------------------------------ reads (API side, no operator key needed)
@lru_cache(maxsize=1)
def _reader():
    from web3 import Web3

    from .config import abi

    addr = ledger_address()
    if not addr:
        return None
    w3 = Web3(Web3.HTTPProvider(settings.effective_rpc_url, request_kwargs={"timeout": 6}))
    return w3.eth.contract(address=addr, abi=abi("DeliveryLedger"))


def read_voucher(vh: str) -> dict | None:
    """Live `getVoucher` read (blocking; call through asyncio.to_thread). None when off / not configured."""
    if settings.chain_mode == "off":
        return None
    c = _reader()
    if c is None:
        return None
    v = c.functions.getVoucher(_b32(vh)).call()
    # (distributor, merchant, poolId, cases, casesReceived, issuedAt, expiresAt, decidedAt, status, decision, amount, noteHash)
    status = ONCHAIN_STATUS.get(int(v[8]), "none")
    return {"status": status, "decision": DECISION_NAMES.get(int(v[9])), "cases": int(v[3]),
            "cases_received": int(v[4]) if status == "decided" else None, "merchant": v[1], "distributor": v[0],
            "expires_at": int(v[6]), "decided_at": int(v[7]) or None}


def read_identity(wallet: str) -> dict | None:
    """Live `identityOf` read (blocking). {merchant_id_hex, shop_name} or {} when unregistered; None when off."""
    if settings.chain_mode == "off":
        return None
    c = _reader()
    if c is None:
        return None
    mid, name, _at = c.functions.identityOf(to_checksum_address(wallet)).call()
    mid = "0x" + bytes(mid).hex()
    return {} if mid == ZERO32 else {"merchant_id_hex": mid, "shop_name": name}


def chain_id() -> int | None:
    if settings.chain_mode == "off":
        return None
    from .config import deployment

    cid = deployment().get("chainId")
    return int(cid) if cid else (11155111 if settings.chain_mode == "sepolia" else 31337)
