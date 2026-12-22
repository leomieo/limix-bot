CREATE TABLE limix_voice_access (
  principal TEXT PRIMARY KEY NOT NULL REFERENCES managed_cloud_beta(principal) ON DELETE CASCADE,
  access_class TEXT NOT NULL CHECK (access_class IN ('internal','customer')),
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL
);
CREATE TABLE limix_voice_access_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  principal TEXT NOT NULL,
  access_class TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL
);
