-- ACCOUNT_DB only. Keep historical events unchanged. Never guess which grant
-- funded a pre-migration reading or automatically reclaim an unmapped grant.
CREATE TABLE app_credit_lots (
  grant_id TEXT PRIMARY KEY REFERENCES app_credit_events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  subscription_id TEXT,
  plan_id TEXT NOT NULL,
  remaining INTEGER NOT NULL CHECK (remaining >= 0),
  valid_until TEXT NOT NULL,
  confirmed INTEGER NOT NULL DEFAULT 0,
  revoked_by TEXT
);
CREATE INDEX app_credit_lots_owner ON app_credit_lots(user_id, revoked_by, valid_until);
CREATE TABLE app_credit_allocations (
  consume_id TEXT NOT NULL REFERENCES app_credit_events(id) ON DELETE CASCADE,
  grant_id TEXT NOT NULL REFERENCES app_credit_lots(grant_id) ON DELETE CASCADE,
  units INTEGER NOT NULL CHECK (units > 0),
  PRIMARY KEY(consume_id, grant_id)
);
