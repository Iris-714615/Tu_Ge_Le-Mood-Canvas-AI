CREATE TABLE IF NOT EXISTS app_trial_migrations (
  migration_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  source_consumed_credits INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trial_migrations_user ON app_trial_migrations(user_id, created_at);
