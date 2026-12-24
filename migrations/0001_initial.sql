-- FSF Burundi photo administration — Cloudflare D1 / SQLite
-- No personal email, credentials, tokens, child names or child case data belong in this migration.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('principal', 'technique', 'editeur')),
  password_salt TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL DEFAULT '',
  password_iterations INTEGER NOT NULL DEFAULT 310000 CHECK (password_iterations BETWEEN 100000 AND 1000000),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (length(trim(email)) > 3),
  CHECK (email = lower(trim(email))),
  CHECK (role <> 'principal' OR active = 1)
);

-- Stable admin IDs are used by all foreign keys; email addresses may change safely.
CREATE INDEX IF NOT EXISTS admin_users_role_active ON admin_users(role, active);

CREATE TRIGGER IF NOT EXISTS admin_users_id_immutable
BEFORE UPDATE OF id ON admin_users
WHEN NEW.id <> OLD.id
BEGIN
  SELECT RAISE(ABORT, 'administrator IDs are immutable');
END;

-- The principal account is unique; no more than three technical accounts may exist.
CREATE TRIGGER IF NOT EXISTS admin_users_limit_insert
BEFORE INSERT ON admin_users
BEGIN
  SELECT CASE
    WHEN NEW.role = 'principal'
      AND EXISTS (SELECT 1 FROM admin_users WHERE role = 'principal')
    THEN RAISE(ABORT, 'only one primary administrator is allowed')
    WHEN NEW.role = 'technique'
      AND (SELECT COUNT(*) FROM admin_users WHERE role = 'technique') >= 3
    THEN RAISE(ABORT, 'at most three technical administrators are allowed')
  END;
END;

CREATE TRIGGER IF NOT EXISTS admin_users_limit_update
BEFORE UPDATE OF role ON admin_users
BEGIN
  SELECT CASE
    WHEN NEW.role = 'primary_admin'
      AND EXISTS (SELECT 1 FROM admin_users WHERE role = 'primary_admin' AND id <> OLD.id)
    THEN RAISE(ABORT, 'only one primary administrator is allowed')
    WHEN NEW.role = 'technical_admin'
      AND (SELECT COUNT(*) FROM admin_users WHERE role = 'technical_admin' AND id <> OLD.id) >= 3
    THEN RAISE(ABORT, 'at most three technical administrators are allowed')
  END;
END;

-- Keep the sole primary administrator active and in the primary role.
-- Recovery must be performed through an explicit account-recovery procedure, not ordinary admin edits.
CREATE TRIGGER IF NOT EXISTS primary_admin_cannot_be_demoted_or_disabled
BEFORE UPDATE OF role, active ON admin_users
WHEN OLD.role = 'principal'
  AND (NEW.role <> 'principal' OR NEW.active <> 1)
BEGIN
  SELECT RAISE(ABORT, 'the primary administrator cannot be demoted or disabled');
END;

-- Accounts are deactivated, never deleted, so audit history remains attributable.
CREATE TRIGGER IF NOT EXISTS admin_users_no_delete
BEFORE DELETE ON admin_users
BEGIN
  SELECT RAISE(ABORT, 'administrator accounts must be deactivated, not deleted');
END;

CREATE TRIGGER IF NOT EXISTS admin_users_updated_at
AFTER UPDATE ON admin_users
WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE admin_users
     SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
   WHERE id = NEW.id;
END;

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
  CHECK (status <> 'published' OR (consent_confirmed = 1 AND length(trim(alt_text)) > 0 AND published_at IS NOT NULL AND length(trim(published_at)) > 0)),
  CHECK (status <> 'draft' OR published_at IS NULL)
);

-- Photo IDs are stable references for audit records and URLs.
CREATE TRIGGER IF NOT EXISTS photos_id_immutable
BEFORE UPDATE OF id ON photos
WHEN NEW.id <> OLD.id
BEGIN
  SELECT RAISE(ABORT, 'photo IDs are immutable');
END;

-- New uploads must enter the moderation queue as drafts; publication is a separate action.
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

CREATE INDEX IF NOT EXISTS photos_public_gallery
  ON photos(status, published_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS photos_created_at
  ON photos(created_at DESC);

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
    'admin_created', 'admin_disabled', 'admin_role_changed',
    'photo_uploaded', 'photo_published', 'photo_unpublished', 'photo_updated', 'photo_deleted',
    'photo_delete_failed'
  )),
  photo_id TEXT,
  target_admin_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (actor_id) REFERENCES admin_users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY (target_admin_id) REFERENCES admin_users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CHECK (length(action) <= 40)
);

-- Audit events are append-only. Corrections are recorded as new events.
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

CREATE INDEX IF NOT EXISTS audit_events_created_at
  ON audit_events(created_at DESC);


-- Password sessions are opaque, random and stored only as SHA-256 token hashes.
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

-- Login throttling stores a keyed fingerprint, never a raw IP address.
CREATE TABLE IF NOT EXISTS auth_attempts (
  fingerprint TEXT PRIMARY KEY NOT NULL,
  failures INTEGER NOT NULL CHECK (failures BETWEEN 1 AND 100),
  window_started TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
