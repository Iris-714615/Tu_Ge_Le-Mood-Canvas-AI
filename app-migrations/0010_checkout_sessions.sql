ALTER TABLE app_checkout_orders ADD COLUMN provider_session_id TEXT;
ALTER TABLE app_checkout_orders ADD COLUMN checkout_url TEXT;
ALTER TABLE app_checkout_orders ADD COLUMN checkout_url_expires_at INTEGER;
ALTER TABLE app_checkout_orders ADD COLUMN provider_error_code TEXT;
ALTER TABLE app_checkout_orders ADD COLUMN session_created_at INTEGER;
CREATE INDEX IF NOT EXISTS idx_checkout_orders_provider_session ON app_checkout_orders(provider, provider_session_id);
