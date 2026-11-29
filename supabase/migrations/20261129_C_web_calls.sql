-- Agent C: in-app (web) calls + reminder calls. Additive and idempotent: safe to run more than once.
-- Applied with: cd backend && .venv\Scripts\python -m app.scripts.apply_sql ../supabase/migrations/20261129_C_web_calls.sql
-- (calls.channel already exists: 'pstn' | 'web'.)

-- when the merchant app last polled GET /m/incoming-call (app open = an in-app call can ring)
create table if not exists merchant_presence (
  merchant_id uuid primary key,
  seen_at     timestamptz not null
);

-- one automatic reminder per (kind, ref, merchant); the unique constraint is the dedupe
create table if not exists call_reminders (
  id          bigserial primary key,
  kind        varchar(16) not null,
  ref         varchar(80) not null,
  merchant_id uuid not null,
  channel     varchar(8),
  call_id     uuid,
  created_at  timestamptz not null,
  constraint uq_call_reminders_kind_ref_merchant unique (kind, ref, merchant_id)
);
create index if not exists ix_call_reminders_merchant_id on call_reminders (merchant_id);

-- RLS on, no policies: only the backend (table owner) can touch these
alter table merchant_presence enable row level security;
alter table call_reminders enable row level security;
