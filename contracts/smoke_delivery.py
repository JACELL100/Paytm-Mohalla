"""End-to-end check of DeliveryLedger + MohallaPools with web3.py (the same calls the backend relayer makes):

createPool -> mint + permit + commit (pool Funded) -> registerIdentity -> distributor-signed issueVoucher
-> shop-signed recordDecision(received) -> shop-signed confirmDelivery (escrow release).

    python smoke_delivery.py --network sepolia     # uses DEPLOYER_PRIVATE_KEY + MERCHANT_MNEMONIC from .env
Gas is estimated per tx (x1.2) and printed, so the relayer limits can be checked against real numbers.
"""

from __future__ import annotations

import argparse
import json
import os
import time
import uuid
from pathlib import Path

from dotenv import load_dotenv
from eth_abi import encode
from eth_account import Account
from web3 import Web3

from deploy import ANVIL_KEY, send
from smoke_test import MNEMONIC, sign_typed

HERE = Path(__file__).resolve().parent
ABI_DIR = HERE.parent / "backend" / "app" / "chain" / "abi"
Account.enable_unaudited_hdwallet_features()
# same EIP-712 types as backend/app/chain/ledger.py
ISSUE_TYPES = [{"name": "voucherHash", "type": "bytes32"}, {"name": "poolId", "type": "bytes32"},
               {"name": "merchant", "type": "address"}, {"name": "cases", "type": "uint32"},
               {"name": "expiresAt", "type": "uint64"}, {"name": "nonce", "type": "uint256"}]
DECISION_TYPES = [{"name": "voucherHash", "type": "bytes32"}, {"name": "decision", "type": "uint8"},
                  {"name": "casesReceived", "type": "uint32"}, {"name": "noteHash", "type": "bytes32"},
                  {"name": "nonce", "type": "uint256"}]


def wallet(i: int):
    return Account.from_mnemonic(os.getenv("MERCHANT_MNEMONIC") or MNEMONIC, account_path=f"m/44'/60'/0'/0/{i}")


def tx(w3, op, fn, label):
    # public RPCs are load-balanced (the estimating node may lag a block) and the operator wallet is shared with the
    # Render relayer (a nonce may be taken under us): rebuild with a fresh nonce and retry
    for attempt in range(6):
        try:
            t = fn.build_transaction({"from": op.address,
                                      "nonce": w3.eth.get_transaction_count(op.address, "pending")})
            for k in ("maxFeePerGas", "maxPriorityFeePerGas", "gas"):
                t.pop(k, None)
            return send(w3, op, t, label)
        except Exception as e:  # noqa: BLE001
            if attempt == 5:
                raise
            print(f"  retry {label}: {str(e)[:80]}")
            time.sleep(4)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--network", default="local")
    args = ap.parse_args()
    load_dotenv(HERE / ".env")
    rpc = os.environ["SEPOLIA_RPC_URL"] if args.network == "sepolia" else "http://127.0.0.1:8545"
    op = Account.from_key(os.environ["DEPLOYER_PRIVATE_KEY"] if args.network == "sepolia" else ANVIL_KEY)
    dep = json.loads((ABI_DIR / f"deployment.{args.network}.json").read_text())
    w3 = Web3(Web3.HTTPProvider(rpc, request_kwargs={"timeout": 60}))
    cid = w3.eth.chain_id
    ld = lambda n: json.loads((ABI_DIR / f"{n}.json").read_text())  # noqa: E731
    tinr = w3.eth.contract(address=dep["tinr"], abi=ld("MockINR"))
    pools = w3.eth.contract(address=dep["pools"], abi=ld("MohallaPools"))
    ledger = w3.eth.contract(address=dep["deliveryLedger"], abi=ld("DeliveryLedger"))
    pd = {"name": "MohallaPools", "version": "1", "chainId": cid, "verifyingContract": dep["pools"]}
    td = {"name": "Mohalla Test Rupee", "version": "1", "chainId": cid, "verifyingContract": dep["tinr"]}
    lgd = {"name": "MohallaDelivery", "version": "1", "chainId": cid, "verifyingContract": dep["deliveryLedger"]}

    shop, dist = wallet(9000 + int(time.time()) % 500), wallet(9900)
    price, qty = 85_360, 2
    pool_id = Web3.keccak(text=f"TEST smoke {uuid.uuid4()}")
    now = w3.eth.get_block("latest")["timestamp"]
    links = {}

    links["createPool"] = tx(w3, op, pools.functions.createPool(pool_id, dist.address, price, qty, now + 3600, now + 86400),
                             "createPool")
    tx(w3, op, tinr.functions.mint(shop.address, qty * price), "mint")
    mx = 2**256 - 1
    sig = sign_typed(shop, td, {"Permit": [{"name": "owner", "type": "address"}, {"name": "spender", "type": "address"},
                                           {"name": "value", "type": "uint256"}, {"name": "nonce", "type": "uint256"},
                                           {"name": "deadline", "type": "uint256"}]}, "Permit",
                     {"owner": shop.address, "spender": dep["pools"], "value": mx,
                      "nonce": tinr.functions.nonces(shop.address).call(), "deadline": now + 86400})
    tx(w3, op, tinr.functions.permit(shop.address, dep["pools"], mx, now + 86400, sig[64], sig[:32], sig[32:64]), "permit")
    sig = sign_typed(shop, pd, {"Commit": [{"name": "poolId", "type": "bytes32"}, {"name": "qty", "type": "uint32"},
                                           {"name": "nonce", "type": "uint256"}]}, "Commit",
                     {"poolId": pool_id, "qty": qty, "nonce": pools.functions.nonces(shop.address).call()})
    tx(w3, op, pools.functions.commitFor(pool_id, shop.address, qty, sig), "commitFor (pool funded)")

    mid = uuid.uuid4()
    links["registerIdentity"] = tx(w3, op, ledger.functions.registerIdentity(
        shop.address, mid.bytes + b"\x00" * 16, "TEST Smoke Kirana"), "registerIdentity")

    vid, salt = os.urandom(32), os.urandom(32)
    exp = now + 86400
    amount = qty * price
    vh = Web3.keccak(encode(["bytes32", "bytes32", "address", "address", "uint32", "uint256", "uint64", "bytes32"],
                            [vid, pool_id, shop.address, dist.address, qty, amount, exp, salt]))
    assert vh == ledger.functions.hashVoucher((vid, pool_id, shop.address, dist.address, qty, amount, exp, salt)).call()
    sig = sign_typed(dist, lgd, {"IssueVoucher": ISSUE_TYPES}, "IssueVoucher",
                     {"voucherHash": vh, "poolId": pool_id, "merchant": shop.address, "cases": qty, "expiresAt": exp,
                      "nonce": ledger.functions.nonces(dist.address).call()})
    links["issueVoucher"] = tx(w3, op, ledger.functions.issueVoucher(
        (vid, pool_id, shop.address, dist.address, qty, amount, exp, salt), vh, sig), "issueVoucher")

    note = Web3.keccak(text="TEST all good")
    sig = sign_typed(shop, lgd, {"DeliveryDecision": DECISION_TYPES}, "DeliveryDecision",
                     {"voucherHash": vh, "decision": 1, "casesReceived": qty, "noteHash": note,
                      "nonce": ledger.functions.nonces(shop.address).call()})
    links["recordDecision"] = tx(w3, op, ledger.functions.recordDecision(vh, 1, qty, note, sig), "recordDecision")

    sig = sign_typed(shop, pd, {"Delivery": [{"name": "poolId", "type": "bytes32"}, {"name": "nonce", "type": "uint256"}]},
                     "Delivery", {"poolId": pool_id, "nonce": pools.functions.nonces(shop.address).call()})
    links["confirmDelivery"] = tx(w3, op, pools.functions.confirmDelivery(pool_id, shop.address, sig),
                                  "confirmDelivery (release)")

    time.sleep(6)  # let the load-balanced RPC catch up before reading state
    v = ledger.functions.getVoucher(vh).call()
    assert v[8] == 2 and v[9] == 1 and v[4] == qty, v
    fee = amount * dep["feeBps"] // 10_000
    assert tinr.functions.balanceOf(dist.address).call() >= amount - fee
    print(f"OK voucher {vh.hex()} decided=received, distributor paid {(amount - fee) / 100:.2f} tINR")
    if args.network == "sepolia":
        for k, r in links.items():
            print(f"  {k}: https://sepolia.etherscan.io/tx/0x{r.transactionHash.hex().removeprefix('0x')}  gas {r.gasUsed}")


if __name__ == "__main__":
    main()
