-- FSF Burundi — additive D1 migration for the inspected legacy schema.
-- Prerequisite: admin_users, admin_users_role_active, admin_users_id_immutable,
-- and developer_cannot_be_demoted_or_disabled already exist.
-- This migration intentionally does not alter or drop any existing admin_users object.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  image_blob BLOB NOT NULL DEFAULT X'',
  mime_type TEXT NOT NULL CHECK (mime_type = 'image/jpeg'),
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes < 500000),
  width_px INTEGER NOT NULL CHECK (width_px BETWEEN 1 AND 1200),
  height_px INTEGER NOT NULL CHECK (height_px > 0),
  caption TEXT NOT NULL DEFAULT '',
  alt_text TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  developer_review_required INTEGER NOT NULL DEFAULT 0 CHECK (developer_review_required IN (0, 1)),
  consent_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (consent_confirmed IN (0, 1)),
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  published_at TEXT,
  CHECK (width_px * height_px <= 12000000),
  FOREIGN KEY (created_by) REFERENCES admin_users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY (updated_by) REFERENCES admin_users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CHECK (length(object_key) BETWEEN 1 AND 512),
  CHECK (length(caption) <= 500),
  CHECK (length(alt_text) <= 300),
  CHECK (status <> 'published' OR (consent_confirmed = 1 AND length(trim(alt_text)) > 0 AND published_at IS NOT NULL AND length(trim(published_at)) > 0 AND developer_review_required = 0)),
  CHECK (status <> 'draft' OR published_at IS NULL)
);

CREATE TRIGGER IF NOT EXISTS photos_id_immutable
BEFORE UPDATE OF id ON photos
WHEN NEW.id <> OLD.id
BEGIN
  SELECT RAISE(ABORT, 'photo IDs are immutable');
END;

CREATE TRIGGER IF NOT EXISTS photos_insert_as_draft
BEFORE INSERT ON photos
WHEN NEW.status <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'new photos must be created as drafts');
END;

CREATE TRIGGER IF NOT EXISTS photos_updated_at
AFTER UPDATE ON photos
WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE photos
     SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
   WHERE id = NEW.id;
END;

CREATE INDEX IF NOT EXISTS photos_public_gallery ON photos(status, published_at DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS photos_created_at ON photos(created_at DESC);

CREATE TRIGGER IF NOT EXISTS photos_require_consent_to_publish
BEFORE UPDATE OF status, consent_confirmed, alt_text ON photos
WHEN NEW.status = 'published'
BEGIN
  SELECT CASE
    WHEN NEW.consent_confirmed <> 1
      THEN RAISE(ABORT, 'publication requires recorded consent confirmation')
    WHEN length(trim(NEW.alt_text)) = 0
      THEN RAISE(ABORT, 'publication requires descriptive alt text')
  END;
END;

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN (
    'admin_created', 'admin_disabled', 'admin_deleted', 'admin_role_changed', 'admin_password_reset', 'admin_sessions_revoked',
    'photo_uploaded', 'photo_published', 'photo_unpublished', 'photo_sent_to_developer', 'photo_updated', 'photo_deleted',
    'photo_delete_failed'
  )),
  photo_id TEXT,
  target_admin_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (actor_id) REFERENCES admin_users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY (target_admin_id) REFERENCES admin_users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CHECK (length(action) <= 40)
);

CREATE TRIGGER IF NOT EXISTS audit_events_no_update
BEFORE UPDATE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit events are immutable');
END;

CREATE TRIGGER IF NOT EXISTS audit_events_no_delete
BEFORE DELETE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit events are append-only');
END;

CREATE INDEX IF NOT EXISTS audit_events_created_at ON audit_events(created_at DESC);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  admin_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (admin_id) REFERENCES admin_users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS admin_sessions_expiry ON admin_sessions(expires_at);
CREATE INDEX IF NOT EXISTS admin_sessions_admin ON admin_sessions(admin_id);

CREATE TABLE IF NOT EXISTS auth_attempts (
  fingerprint TEXT PRIMARY KEY NOT NULL,
  failures INTEGER NOT NULL CHECK (failures BETWEEN 1 AND 100),
  window_started TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS admin_users_updated_at
AFTER UPDATE ON admin_users
WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE admin_users
     SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
   WHERE id = NEW.id;
END;

-- Preserve the existing strict developer update guard. This separate guard only
-- prevents deleting the last active developer; endpoint authorization remains mandatory.
CREATE TRIGGER IF NOT EXISTS developer_last_active_delete_guard
BEFORE DELETE ON admin_users
WHEN OLD.role = 'developer'
  AND OLD.active = 1
  AND (SELECT COUNT(*) FROM admin_users WHERE role = 'developer' AND active = 1) <= 1
BEGIN
  SELECT RAISE(ABORT, 'the last active developer account cannot be deleted');
END;
