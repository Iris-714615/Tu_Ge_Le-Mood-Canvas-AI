CREATE INDEX IF NOT EXISTS idx_billing_cycles_account_occurred ON app_billing_cycles(account_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_billing_cycles_state_updated ON app_billing_cycles(state, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_checkout_orders_account_state_updated ON app_checkout_orders(account_id, state, updated_at DESC);
