"""Tables for the on-chain delivery ledger (Agent D). Kept out of models.py so other modules can change that file in
parallel; registered by the import at the bottom of models.py. Both are new tables, so `create_all` adds them to an
existing database (Supabase: supabase/migrations/20261129_D_delivery_ledger.sql).

No foreign keys on purpose: pool ids change on a demo reset and the live-mode tests delete real merchants; a voucher
or identity must never block those."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Integer, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from .core.db import Base, TZDateTime


def _uuid() -> uuid.UUID:
    return uuid.uuid4()


class MerchantIdentity(Base):
    """Operator-attested on-chain identity of a shop: wallet -> (merchant id bytes32, shop name). DeliveryLedger's
    registry holds the same data. Never a phone number or a person's name."""

    __tablename__ = "merchant_identities"
    merchant_id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    wallet_address: Mapped[str] = mapped_column(String(42))
    merchant_id_hex: Mapped[str] = mapped_column(String(66))
    shop_name: Mapped[str] = mapped_column(String(160))
    status: Mapped[str] = mapped_column(String(12), default="pending")  # pending | registered | failed
    tx_id: Mapped[int | None] = mapped_column(BigInteger)
    tx_hash: Mapped[str | None] = mapped_column(String(66))
    attested_at: Mapped[datetime | None] = mapped_column(TZDateTime)
    created_at: Mapped[datetime] = mapped_column(TZDateTime)
    updated_at: Mapped[datetime | None] = mapped_column(TZDateTime)


class DeliveryVoucher(Base):
    """One delivery QR raised by a distributor for one shop in a funded pool (see docs/API_CONTRACT.md
    "Delivery QR (on-chain)"). `voucher_hash` is what the QR carries and what DeliveryLedger stores."""

    __tablename__ = "delivery_vouchers"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    voucher_hash: Mapped[str] = mapped_column(String(66), unique=True, index=True)
    pool_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    merchant_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    distributor_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    sku_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    chain_pool_id: Mapped[str] = mapped_column(String(66))
    merchant_wallet: Mapped[str] = mapped_column(String(42))
    distributor_wallet: Mapped[str] = mapped_column(String(42))  # signer of IssueVoucher
    distributor_wallet_index: Mapped[int] = mapped_column(Integer)
    cases: Mapped[int] = mapped_column(Integer)
    amount_paise: Mapped[int] = mapped_column(BigInteger)
    salt: Mapped[str] = mapped_column(String(66))
    expires_at_unix: Mapped[int] = mapped_column(BigInteger)  # exactly as hashed / stored on-chain (real time)
    issued_at: Mapped[datetime] = mapped_column(TZDateTime)
    expires_at: Mapped[datetime] = mapped_column(TZDateTime)  # app clock (demo clock in demo mode)
    status: Mapped[str] = mapped_column(String(16), default="issued", index=True)
    # issued | received | partial | not_received | cancelled
    cases_received: Mapped[int | None] = mapped_column(Integer)
    note: Mapped[str | None] = mapped_column(Text)
    note_hash: Mapped[str | None] = mapped_column(String(66))
    decided_at: Mapped[datetime | None] = mapped_column(TZDateTime)
    issue_tx_id: Mapped[int | None] = mapped_column(BigInteger)
    decision_tx_id: Mapped[int | None] = mapped_column(BigInteger)
    release_tx_id: Mapped[int | None] = mapped_column(BigInteger)
    cancel_tx_id: Mapped[int | None] = mapped_column(BigInteger)
    # tx hashes copied from chain_txs once known (a demo reset truncates chain_txs; the hashes must survive it)
    issue_tx_hash: Mapped[str | None] = mapped_column(String(66))
    decision_tx_hash: Mapped[str | None] = mapped_column(String(66))
    release_tx_hash: Mapped[str | None] = mapped_column(String(66))
    issue_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    created_at: Mapped[datetime] = mapped_column(TZDateTime)
    updated_at: Mapped[datetime | None] = mapped_column(TZDateTime)
