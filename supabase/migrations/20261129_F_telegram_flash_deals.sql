-- Telegram alerts + customer flash deals (from ui-improvement). Additive, RLS on with no policies (backend only).

CREATE TABLE IF NOT EXISTS telegram_subscriptions (
	id UUID NOT NULL, 
	chat_id BIGINT NOT NULL, 
	username VARCHAR(64), 
	first_name VARCHAR(120), 
	role VARCHAR(16) NOT NULL, 
	merchant_id UUID, 
	distributor_id UUID, 
	lang VARCHAR(4) NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(merchant_id) REFERENCES merchants (id), 
	FOREIGN KEY(distributor_id) REFERENCES distributors (id)
);

CREATE INDEX IF NOT EXISTS ix_telegram_subscriptions_merchant_id ON telegram_subscriptions (merchant_id);

CREATE UNIQUE INDEX IF NOT EXISTS ix_telegram_subscriptions_chat_id ON telegram_subscriptions (chat_id);

CREATE INDEX IF NOT EXISTS ix_telegram_subscriptions_role ON telegram_subscriptions (role);

CREATE INDEX IF NOT EXISTS ix_telegram_subscriptions_distributor_id ON telegram_subscriptions (distributor_id);

alter table public.telegram_subscriptions enable row level security;

CREATE TABLE IF NOT EXISTS flash_deals (
	id UUID NOT NULL, 
	merchant_id UUID NOT NULL, 
	pool_id UUID, 
	sku_id UUID, 
	title_en VARCHAR(160) NOT NULL, 
	title_hi VARCHAR(160) NOT NULL, 
	discount_pct INTEGER NOT NULL, 
	original_price_paise INTEGER NOT NULL, 
	deal_price_paise INTEGER NOT NULL, 
	coupon_code VARCHAR(32) NOT NULL, 
	broadcast_count INTEGER NOT NULL, 
	claims_count INTEGER NOT NULL, 
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(merchant_id) REFERENCES merchants (id), 
	FOREIGN KEY(sku_id) REFERENCES skus (id), 
	UNIQUE (coupon_code)
);

CREATE INDEX IF NOT EXISTS ix_flash_deals_merchant_id ON flash_deals (merchant_id);

CREATE INDEX IF NOT EXISTS ix_flash_deals_pool_id ON flash_deals (pool_id);

alter table public.flash_deals enable row level security;
