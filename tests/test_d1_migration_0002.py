import sqlite3
from pathlib import Path
import tempfile


def expect_integrity_error(db, statement, params, message):
    try:
        db.execute(statement, params)
    except sqlite3.IntegrityError:
        return
    raise AssertionError(message)


# Reproduce the inspected D1 state exactly: existing account table, one index,
# immutable-ID trigger and strict developer update trigger, with zero accounts.
legacy_schema = """
PRAGMA foreign_keys = ON;
CREATE TABLE admin_users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('developer', 'admin')),
  password_salt TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL DEFAULT '',
  password_iterations INTEGER NOT NULL DEFAULT 310000 CHECK (password_iterations BETWEEN 100000 AND 1000000),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (length(trim(email)) > 3),
  CHECK (email = lower(trim(email))),
  CHECK (role <> 'developer' OR active = 1)
);
CREATE INDEX admin_users_role_active ON admin_users(role, active);
CREATE TRIGGER admin_users_id_immutable
BEFORE UPDATE OF id ON admin_users
WHEN NEW.id <> OLD.id
BEGIN
  SELECT RAISE(ABORT, 'administrator IDs are immutable');
END;
CREATE TRIGGER developer_cannot_be_demoted_or_disabled
BEFORE UPDATE OF role, active ON admin_users
WHEN OLD.role = 'developer' AND (NEW.role <> 'developer' OR NEW.active <> 1)
BEGIN
  SELECT RAISE(ABORT, 'developer accounts cannot be demoted or disabled through admin management');
END;
"""

migration_0001 = Path("migrations/0001_initial.sql").read_text(encoding="utf-8")
migration = Path("migrations/0002_add_photo_admin.sql").read_text(encoding="utf-8")
with tempfile.NamedTemporaryFile(suffix=".sqlite") as tmp:
    db = sqlite3.connect(tmp.name)
    db.execute("PRAGMA foreign_keys = ON")
    db.executescript(legacy_schema)

    assert db.execute("SELECT COUNT(*) FROM admin_users").fetchone()[0] == 0
    before = {
        row[0]: row[1]
        for row in db.execute(
            "SELECT name, sql FROM sqlite_master WHERE type IN ('index', 'trigger') AND name NOT LIKE 'sqlite_%'"
        )
    }

    # Exercise the exact CLI sequence: 0001 followed by 0002. Both files must
    # be safe on this inspected legacy schema, while preserving existing objects.
    db.executescript(migration_0001)
    db.executescript(migration)

    after = {
        row[0]: row[1]
        for row in db.execute(
            "SELECT name, sql FROM sqlite_master WHERE type IN ('index', 'trigger') AND name NOT LIKE 'sqlite_%'"
        )
    }
    for name, sql in before.items():
        assert after.get(name) == sql, f"Existing object changed or disappeared: {name}"

    tables = {
        row[0]
        for row in db.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
        )
    }
    assert {"admin_users", "photos", "audit_events", "admin_sessions", "auth_attempts"} <= tables

    # The strict trigger must reject demotion and disabling even with two developers.
    db.execute(
        "INSERT INTO admin_users(id,email,role) VALUES(?,?,?)",
        ("dev1", "developer1@example.org", "developer"),
    )
    db.execute(
        "INSERT INTO admin_users(id,email,role) VALUES(?,?,?)",
        ("dev2", "developer2@example.org", "developer"),
    )
    db.execute(
        "INSERT INTO admin_users(id,email,role) VALUES(?,?,?)",
        ("admin1", "admin1@example.org", "admin"),
    )
    expect_integrity_error(
        db, "UPDATE admin_users SET role='admin' WHERE id='dev1'", (),
        "developer was demoted while another active developer existed",
    )
    expect_integrity_error(
        db, "UPDATE admin_users SET active=0 WHERE id='dev1'", (),
        "developer was disabled while another active developer existed",
    )

    # The new photo table is draft-first and enforces its account foreign keys.
    db.execute(
        "INSERT INTO photos(id,object_key,mime_type,file_size_bytes,width_px,height_px,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?)",
        ("photo1", "d1:photo1", "image/jpeg", 280000, 1200, 900, "dev1", "dev1"),
    )
    expect_integrity_error(
        db,
        "INSERT INTO photos(id,object_key,mime_type,file_size_bytes,width_px,height_px,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?)",
        ("bad-photo", "d1:bad", "image/jpeg", 280000, 1200, 900, "unknown", "dev1"),
        "photo accepted an unknown creator foreign key",
    )
    expect_integrity_error(
        db, "UPDATE photos SET status='published' WHERE id='photo1'", (),
        "photo was published without consent and alt text",
    )

    db.execute(
        "INSERT INTO audit_events(id,actor_id,action,photo_id) VALUES(?,?,?,?)",
        ("event1", "dev1", "photo_uploaded", "photo1"),
    )
    expect_integrity_error(
        db, "UPDATE audit_events SET action='photo_updated' WHERE id='event1'", (),
        "audit event was mutable",
    )
    expect_integrity_error(
        db, "DELETE FROM audit_events WHERE id='event1'", (),
        "audit event was deletable",
    )

    db.execute(
        "INSERT INTO admin_sessions(id,admin_id,token_hash,expires_at) VALUES(?,?,?,?)",
        ("session1", "admin1", "sha256-hash", "2027-01-01T00:00:00Z"),
    )
    db.execute(
        "INSERT INTO auth_attempts(fingerprint,failures,window_started,updated_at) VALUES(?,?,?,?)",
        ("hmac-fingerprint", 1, "2026-12-25T00:00:00Z", "2026-12-25T00:00:00Z"),
    )

    # Existing ID immutability remains active after migration.
    expect_integrity_error(
        db, "UPDATE admin_users SET id='renamed' WHERE id='dev1'", (),
        "administrator ID became mutable",
    )
    db.close()


# Fresh-install path: applying both tracked migrations in order must also work.
with tempfile.NamedTemporaryFile(suffix=".sqlite") as tmp:
    fresh = sqlite3.connect(tmp.name)
    fresh.execute("PRAGMA foreign_keys = ON")
    fresh.executescript(migration_0001)
    fresh.executescript(migration)
    fresh_tables = {
        row[0]
        for row in fresh.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
        )
    }
    assert {"admin_users", "photos", "audit_events", "admin_sessions", "auth_attempts"} <= fresh_tables
    fresh.close()

print("D1 migrations 0001 + 0002 tests passed: existing objects preserved, strict developer protection retained, four tables and security constraints created.")
