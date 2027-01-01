CREATE TABLE IF NOT EXISTS app_membership_interest (
  user_id TEXT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL,
  cadence TEXT NOT NULL DEFAULT 'monthly',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS app_membership_interest_plan_idx ON app_membership_interest(plan_id, updated_at);
