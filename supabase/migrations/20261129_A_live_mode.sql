-- Live mode (Agent A): sandbox flag on seeded rows, distributor phone, distributor case price per scheme.
-- Idempotent and additive. Apply with:  python -m app.scripts.apply_sql ../supabase/migrations/20261129_A_live_mode.sql
ALTER TABLE merchants ADD COLUMN IF NOT EXISTS is_simulated boolean NOT NULL DEFAULT false;
ALTER TABLE distributors ADD COLUMN IF NOT EXISTS is_simulated boolean NOT NULL DEFAULT false;
ALTER TABLE distributors ADD COLUMN IF NOT EXISTS phone varchar(20);
ALTER TABLE pools ADD COLUMN IF NOT EXISTS is_simulated boolean NOT NULL DEFAULT false;
ALTER TABLE schemes ADD COLUMN IF NOT EXISTS case_price_paise integer;

-- backfill: the seeded sandbox = the 300 synthetic shops (wallet index 101..400 = 100 + shop_no),
-- the 4 seeded distributors, and every pool of a seeded distributor. Real sign-ups get wallet index >= 401.
UPDATE merchants SET is_simulated = true WHERE wallet_index BETWEEN 101 AND 400 AND is_simulated = false;
UPDATE distributors SET is_simulated = true
  WHERE key IN ('ganesh', 'mahalaxmi', 'saikrupa', 'konkan') AND is_simulated = false;
UPDATE pools SET is_simulated = true
  WHERE is_simulated = false AND distributor_id IN (SELECT id FROM distributors WHERE is_simulated);

CREATE INDEX IF NOT EXISTS ix_pools_is_simulated ON pools (is_simulated);
CREATE INDEX IF NOT EXISTS ix_merchants_is_simulated ON merchants (is_simulated);
