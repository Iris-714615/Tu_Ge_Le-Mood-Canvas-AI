CREATE TABLE IF NOT EXISTS app_billing_subscriptions (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_subscription_id TEXT NOT NULL,
  provider_customer_id TEXT,
  account_id TEXT NOT NULL,
  order_id TEXT,
  plan_id TEXT NOT NULL,
  cadence TEXT NOT NULL CHECK (cadence IN ('monthly', 'annual')),
  status TEXT NOT NULL CHECK (status IN ('trialing', 'active', 'past_due', 'canceling', 'canceled', 'expired')),
  current_period_start INTEGER,
  current_period_end INTEGER,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  canceled_at INTEGER,
  default_payment_method_status TEXT,
  last_invoice_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(provider, provider_subscription_id)
);
CREATE INDEX IF NOT EXISTS idx_billing_subscriptions_account_updated ON app_billing_subscriptions(account_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_billing_subscriptions_status_period ON app_billing_subscriptions(status, current_period_end);

CREATE TABLE IF NOT EXISTS app_billing_cycles (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_invoice_id TEXT NOT NULL,
  provider_subscription_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  order_id TEXT,
  plan_id TEXT NOT NULL,
  cadence TEXT NOT NULL CHECK (cadence IN ('monthly', 'annual')),
  state TEXT NOT NULL CHECK (state IN ('paid', 'failed', 'pending')),
  period_start INTEGER,
  period_end INTEGER,
  amount_cents INTEGER,
  currency TEXT,
  credits INTEGER NOT NULL DEFAULT 0,
  credits_granted INTEGER NOT NULL DEFAULT 0,
  event_id TEXT,
  occurred_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(provider, provider_invoice_id)
);
CREATE INDEX IF NOT EXISTS idx_billing_cycles_subscription_period ON app_billing_cycles(provider_subscription_id, period_start DESC);
CREATE INDEX IF NOT EXISTS idx_billing_cycles_account_created ON app_billing_cycles(account_id, created_at DESC);
