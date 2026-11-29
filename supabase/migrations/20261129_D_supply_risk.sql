-- Supply Risk Engine: evidence (news headlines, market / weather readings, demo scenarios) behind the
-- per-product supply warnings shown while ordering. Additive and idempotent: safe to run more than once.
-- Applied with: cd backend && .venv\Scripts\python -m app.scripts.apply_sql ../supabase/migrations/20261129_D_supply_risk.sql

create table if not exists supply_signals (
  id           bigserial primary key,
  key          varchar(64) not null unique,   -- news: hash(driver + link); market: m:<ticker>; scenario: s:<key>:<n>
  driver       varchar(32) not null,          -- edible_oil | shipping_routes | transport | wheat | ...
  kind         varchar(12) not null,          -- news | market | weather | scenario
  title        text not null,
  url          varchar(1000),
  source       varchar(160),
  severity     double precision not null,     -- 0..1 before recency decay
  detail       json,
  published_at timestamptz not null,
  fetched_at   timestamptz not null
);
create index if not exists ix_supply_signals_driver on supply_signals (driver);

-- RLS on, no policies: only the backend (table owner) can touch it
alter table supply_signals enable row level security;
