CREATE TABLE IF NOT EXISTS app_quality_feedback (
  idempotency_key TEXT PRIMARY KEY,
  occurred_at INTEGER NOT NULL,
  vision TEXT NOT NULL CHECK (vision IN ('yes', 'no')),
  emotion TEXT NOT NULL CHECK (emotion IN ('yes', 'no')),
  natural TEXT NOT NULL CHECK (natural IN ('yes', 'no')),
  corrected INTEGER NOT NULL CHECK (corrected IN (0, 1)),
  repeat_detected INTEGER NOT NULL CHECK (repeat_detected IN (0, 1)),
  evidence_level TEXT NOT NULL CHECK (evidence_level IN ('user', 'blind_review', 'model_replay')),
  locale TEXT
);
CREATE INDEX IF NOT EXISTS app_quality_feedback_occurred_idx ON app_quality_feedback(occurred_at DESC);
