CREATE TABLE IF NOT EXISTS app_checkout_orders (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  cadence TEXT NOT NULL CHECK (cadence IN ('monthly', 'annual')),
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'CNY',
  state TEXT NOT NULL CHECK (state IN ('created', 'pending', 'paid', 'failed', 'canceled', 'refunded')),
  provider TEXT NOT NULL DEFAULT 'pending',
  provider_ref TEXT,
  idempotency_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(account_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_checkout_orders_account_updated ON app_checkout_orders(account_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_checkout_orders_state_updated ON app_checkout_orders(state, updated_at DESC);
