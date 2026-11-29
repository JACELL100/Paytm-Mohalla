"""Tables for real merchant data (statement uploads, test top-ups, Paytm webhook). Kept out of models.py so
other modules can change that file in parallel; registered by the import at the bottom of models.py.
All are new tables, so `create_all` adds them to an existing database (Supabase: see
supabase/migrations/20261129_B_real_data.sql)."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import JSON, BigInteger, Date, ForeignKey, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from .core.db import Base, TZDateTime


def _uuid() -> uuid.UUID:
    return uuid.uuid4()


class SalesUpload(Base):
    """One sales import: a Paytm statement file (csv | xlsx | pdf), a voice entry, or the webhook."""

    __tablename__ = "sales_uploads"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    merchant_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("merchants.id"), index=True)
    source: Mapped[str] = mapped_column(String(24))  # paytm_csv | paytm_xlsx | paytm_pdf | voice | sample_*
    filename: Mapped[str | None] = mapped_column(String(200))
    rows: Mapped[int] = mapped_column(Integer, default=0)  # data rows read from the file
    rows_used: Mapped[int] = mapped_column(Integer, default=0)  # successful incoming payments kept
    days: Mapped[int] = mapped_column(Integer, default=0)
    period_start: Mapped[date | None] = mapped_column(Date)
    period_end: Mapped[date | None] = mapped_column(Date)
    total_paise: Mapped[int] = mapped_column(BigInteger, default=0)
    summary: Mapped[dict] = mapped_column(JSON, default=dict)  # columns detected, skipped counts, format
    created_at: Mapped[datetime] = mapped_column(TZDateTime)


class WalletTopup(Base):
    """Test money added to the escrow wallet (no real payment), minted as tINR through the chain outbox."""

    __tablename__ = "wallet_topups"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    merchant_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("merchants.id"), index=True)
    amount_paise: Mapped[int] = mapped_column(BigInteger)
    source: Mapped[str] = mapped_column(String(16), default="test")  # test | paytm_staging
    status: Mapped[str] = mapped_column(String(12), default="done")  # pending | done | failed
    order_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    chain_tx_id: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(TZDateTime)
    completed_at: Mapped[datetime | None] = mapped_column(TZDateTime)


class MerchantPaytmLink(Base):
    """Paytm merchant id (MID) -> Mohalla shop, so payment notifications land on the right shop."""

    __tablename__ = "merchant_paytm_links"
    mid: Mapped[str] = mapped_column(String(40), primary_key=True)
    merchant_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("merchants.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(TZDateTime)


class PaytmPayment(Base):
    """Every Paytm notification we accepted, keyed by TXNID so retried webhooks are counted once."""

    __tablename__ = "paytm_payments"
    txn_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    mid: Mapped[str] = mapped_column(String(40))
    order_id: Mapped[str | None] = mapped_column(String(64))
    merchant_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, index=True)
    kind: Mapped[str] = mapped_column(String(12))  # sale | topup | ignored
    amount_paise: Mapped[int] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(24))
    txn_at: Mapped[datetime | None] = mapped_column(TZDateTime)
    raw: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(TZDateTime)
