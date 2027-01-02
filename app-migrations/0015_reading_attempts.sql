-- Account DB only. No drawing bytes, stories, replies or global image identities.
CREATE TABLE IF NOT EXISTS app_reading_attempts (
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  attempt_id TEXT NOT NULL,
  image_key TEXT NOT NULL,
  parent_id TEXT,
  opening INTEGER NOT NULL CHECK (opening IN (0,1)),
  state TEXT NOT NULL CHECK (state IN ('pending','complete','returning','failed')),
  started_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, attempt_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS app_reading_one_followup ON app_reading_attempts(user_id,parent_id)
  WHERE parent_id IS NOT NULL AND state IN ('pending','complete','returning');
CREATE UNIQUE INDEX IF NOT EXISTS app_reading_one_active ON app_reading_attempts(user_id)
  WHERE state IN ('pending','returning');
