-- Pincode onboarding: a shop is set up from its 6-digit PIN, a distributor's coverage is built from the PINs it
-- serves. Additive and idempotent: safe to run more than once, and older app versions simply ignore the columns.
-- Applied with: cd backend && .venv\Scripts\python -m app.scripts.apply_sql ../supabase/migrations/20261129_E_pincodes.sql

alter table merchants add column if not exists pincode varchar(6);
alter table distributors add column if not exists pincodes json;
