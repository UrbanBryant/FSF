-- FSF administration: independent authentication and photo bytes stored in D1.
-- Requires migrations/0001_initial.sql first.

ALTER TABLE admin_users ADD COLUMN access_key_hash TEXT;
ALTER TABLE admin_users ADD COLUMN access_key_rotated_at TEXT;
ALTER TABLE admin_users ADD COLUMN last_login_at TEXT;

CREATE TABLE IF NOT EXISTS auth_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  admin_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  FOREIGN KEY (admin_id) REFERENCES admin_users(id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS auth_sessions_admin_active
  ON auth_sessions(admin_id, expires_at, revoked_at);

CREATE TABLE IF NOT EXISTS auth_login_attempts (
  ip_hash TEXT PRIMARY KEY NOT NULL,
  failures INTEGER NOT NULL CHECK (failures BETWEEN 1 AND 100),
  window_started_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

ALTER TABLE photos ADD COLUMN image_bytes BLOB;
ALTER TABLE photos ADD COLUMN developer_only INTEGER NOT NULL DEFAULT 0
  CHECK (developer_only IN (0, 1));

-- A photo is accepted only after the browser and server have produced a JPEG below 500 KB.
-- D1's per-row limit is 2 MB, leaving room for the metadata columns.
CREATE TRIGGER IF NOT EXISTS photos_require_image_blob_insert
BEFORE INSERT ON photos
WHEN NEW.image_bytes IS NULL OR length(NEW.image_bytes) < 1 OR length(NEW.image_bytes) >= 500000 OR NEW.file_size_bytes <> length(NEW.image_bytes)
BEGIN
  SELECT RAISE(ABORT, 'photo image_bytes must contain a JPEG smaller than 500000 bytes');
END;

CREATE TRIGGER IF NOT EXISTS photos_require_image_blob_update
BEFORE UPDATE OF image_bytes, file_size_bytes ON photos
WHEN NEW.image_bytes IS NULL OR length(NEW.image_bytes) < 1 OR length(NEW.image_bytes) >= 500000 OR NEW.file_size_bytes <> length(NEW.image_bytes)
BEGIN
  SELECT RAISE(ABORT, 'photo image_bytes must contain a JPEG smaller than 500000 bytes');
END;

-- Extend the append-only audit vocabulary without discarding existing audit entries.
DROP TRIGGER IF EXISTS audit_events_no_update;
DROP TRIGGER IF EXISTS audit_events_no_delete;
DROP INDEX IF EXISTS audit_events_created_at;

CREATE TABLE audit_events_new (
  id TEXT PRIMARY KEY NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN (
    'admin_created', 'admin_disabled', 'admin_role_changed', 'admin_key_rotated',
    'photo_uploaded', 'photo_published', 'photo_unpublished', 'photo_updated',
    'photo_deleted', 'photo_delete_failed', 'photo_removed_to_developer'
  )),
  photo_id TEXT,
  target_admin_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (actor_id) REFERENCES admin_users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY (target_admin_id) REFERENCES admin_users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CHECK (length(action) <= 40)
);

INSERT INTO audit_events_new (id, actor_id, action, photo_id, target_admin_id, created_at)
SELECT id, actor_id, action, photo_id, target_admin_id, created_at FROM audit_events;

DROP TABLE audit_events;
ALTER TABLE audit_events_new RENAME TO audit_events;

CREATE TRIGGER audit_events_no_update
BEFORE UPDATE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit events are immutable');
END;

CREATE TRIGGER audit_events_no_delete
BEFORE DELETE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit events are append-only');
END;

CREATE INDEX audit_events_created_at ON audit_events(created_at DESC);
