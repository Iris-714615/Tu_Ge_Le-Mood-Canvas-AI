-- Older rows have no verified grant or payment mapping. Reconcile those manually.
ALTER TABLE app_checkout_orders ADD COLUMN provider_occurred_at INTEGER;
ALTER TABLE app_billing_cycles ADD COLUMN grant_key TEXT;
ALTER TABLE app_billing_cycles ADD COLUMN payment_intent_id TEXT;
ALTER TABLE app_billing_cycles ADD COLUMN refunded_at INTEGER;
CREATE UNIQUE INDEX idx_billing_cycle_payment ON app_billing_cycles(provider, payment_intent_id) WHERE payment_intent_id IS NOT NULL;
CREATE UNIQUE INDEX idx_billing_cycle_grant ON app_billing_cycles(account_id, grant_key) WHERE grant_key IS NOT NULL;
CREATE INDEX idx_billing_cycles_recent ON app_billing_cycles(updated_at DESC, id);
CREATE INDEX idx_checkout_orders_recent ON app_checkout_orders(updated_at DESC, id);
-- Stop for manual review if legacy Stripe orders already have multiple subscriptions.
CREATE UNIQUE INDEX idx_stripe_order_subscription ON app_billing_subscriptions(order_id) WHERE provider = 'stripe' AND order_id IS NOT NULL;
