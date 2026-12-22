CREATE TABLE limix_voice_key (
  principal TEXT PRIMARY KEY,
  key_digest TEXT UNIQUE,
  display_suffix TEXT,
  created_at INTEGER,
  window_id INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0
);
