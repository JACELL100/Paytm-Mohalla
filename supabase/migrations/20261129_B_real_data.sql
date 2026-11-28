-- Real data (Agent B): Paytm statement uploads, test top-ups, Paytm webhook. Additive and idempotent.
-- Applied by: python -m app.scripts.migrate_real_data   (or paste into the Supabase SQL editor)
-- Tables only; no existing table or row is changed. RLS on, no policies (only the backend touches them).

create table if not exists sales_uploads (
    id uuid primary key,
    merchant_id uuid not null references merchants (id),
    source varchar(24) not null,
    filename varchar(200),
    rows integer not null,
    rows_used integer not null,
    days integer not null,
    period_start date,
    period_end date,
    total_paise bigint not null,
    summary json not null,
    created_at timestamptz not null
);
create index if not exists ix_sales_uploads_merchant_id on sales_uploads (merchant_id);

create table if not exists wallet_topups (
    id uuid primary key,
    merchant_id uuid not null references merchants (id),
    amount_paise bigint not null,
    source varchar(16) not null,
    status varchar(12) not null,
    order_id varchar(64) unique,
    chain_tx_id bigint,
    created_at timestamptz not null,
    completed_at timestamptz
);
create index if not exists ix_wallet_topups_merchant_id on wallet_topups (merchant_id);

create table if not exists merchant_paytm_links (
    mid varchar(40) primary key,
    merchant_id uuid not null references merchants (id),
    created_at timestamptz not null
);
create index if not exists ix_merchant_paytm_links_merchant_id on merchant_paytm_links (merchant_id);

create table if not exists paytm_payments (
    txn_id varchar(64) primary key,
    mid varchar(40) not null,
    order_id varchar(64),
    merchant_id uuid,
    kind varchar(12) not null,
    amount_paise bigint not null,
    status varchar(24) not null,
    txn_at timestamptz,
    raw json not null,
    created_at timestamptz not null
);
create index if not exists ix_paytm_payments_merchant_id on paytm_payments (merchant_id);

alter table sales_uploads enable row level security;
alter table wallet_topups enable row level security;
alter table merchant_paytm_links enable row level security;
alter table paytm_payments enable row level security;
