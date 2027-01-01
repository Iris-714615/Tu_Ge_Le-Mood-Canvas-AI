CREATE TABLE IF NOT EXISTS app_artworks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL,
  title TEXT NOT NULL,
  change_text TEXT NOT NULL,
  description TEXT NOT NULL,
  wish TEXT,
  action_text TEXT,
  question TEXT,
  mood TEXT,
  note TEXT,
  task INTEGER,
  seed_change TEXT,
  first_key TEXT NOT NULL,
  last_key TEXT NOT NULL,
  first_type TEXT NOT NULL,
  last_type TEXT NOT NULL,
  starred INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, source_id)
);

CREATE INDEX IF NOT EXISTS app_artworks_user_updated_idx ON app_artworks(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS app_artworks_user_source_idx ON app_artworks(user_id, source_id);

CREATE TABLE IF NOT EXISTS app_artwork_replies (
  id TEXT PRIMARY KEY,
  artwork_id TEXT NOT NULL REFERENCES app_artworks(id) ON DELETE CASCADE,
  letter TEXT,
  personal_meanings_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS app_artwork_replies_artwork_idx ON app_artwork_replies(artwork_id, created_at DESC);

CREATE TABLE IF NOT EXISTS app_artwork_corrections (
  id TEXT PRIMARY KEY,
  artwork_id TEXT NOT NULL REFERENCES app_artworks(id) ON DELETE CASCADE,
  correction_text TEXT NOT NULL,
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS app_artwork_corrections_artwork_idx ON app_artwork_corrections(artwork_id, position ASC);
