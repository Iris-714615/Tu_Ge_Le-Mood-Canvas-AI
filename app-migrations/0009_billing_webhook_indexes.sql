CREATE INDEX IF NOT EXISTS idx_checkout_orders_provider_ref ON app_checkout_orders(provider_ref);
CREATE INDEX IF NOT EXISTS idx_billing_events_payment_id ON app_billing_events(payment_id);
