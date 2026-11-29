-- Agent D: delivery QR on-chain (DeliveryLedger) + on-chain merchant identities. Additive and idempotent.
-- Applied with: cd backend && .venv\Scripts\python -m app.scripts.apply_sql ../supabase/migrations/20261129_D_delivery_ledger.sql
-- No foreign keys on purpose (pool ids change on a demo reset). No phone numbers or personal names here.

create table if not exists merchant_identities (
  merchant_id      uuid primary key,
  wallet_address   varchar(42) not null,
  merchant_id_hex  varchar(66) not null,
  shop_name        varchar(160) not null,
  status           varchar(12) not null default 'pending',
  tx_id            bigint,
  tx_hash          varchar(66),
  attested_at      timestamptz,
  created_at       timestamptz not null,
  updated_at       timestamptz
);

create table if not exists delivery_vouchers (
  id                        uuid primary key,
  voucher_hash              varchar(66) not null,
  pool_id                   uuid not null,
  merchant_id               uuid not null,
  distributor_id            uuid not null,
  sku_id                    uuid not null,
  chain_pool_id             varchar(66) not null,
  merchant_wallet           varchar(42) not null,
  distributor_wallet        varchar(42) not null,
  distributor_wallet_index  integer not null,
  cases                     integer not null,
  amount_paise              bigint not null,
  salt                      varchar(66) not null,
  expires_at_unix           bigint not null,
  issued_at                 timestamptz not null,
  expires_at                timestamptz not null,
  status                    varchar(16) not null default 'issued',
  cases_received            integer,
  note                      text,
  note_hash                 varchar(66),
  decided_at                timestamptz,
  issue_tx_id               bigint,
  decision_tx_id            bigint,
  release_tx_id             bigint,
  cancel_tx_id              bigint,
  issue_tx_hash             varchar(66),
  decision_tx_hash          varchar(66),
  release_tx_hash           varchar(66),
  issue_id                  uuid,
  created_at                timestamptz not null,
  updated_at                timestamptz
);
create unique index if not exists ix_delivery_vouchers_voucher_hash on delivery_vouchers (voucher_hash);
create index if not exists ix_delivery_vouchers_pool_id on delivery_vouchers (pool_id);
create index if not exists ix_delivery_vouchers_merchant_id on delivery_vouchers (merchant_id);
create index if not exists ix_delivery_vouchers_distributor_id on delivery_vouchers (distributor_id);
create index if not exists ix_delivery_vouchers_status on delivery_vouchers (status);

-- RLS on, no policies: only the backend (table owner) can touch these
alter table merchant_identities enable row level security;
alter table delivery_vouchers enable row level security;
