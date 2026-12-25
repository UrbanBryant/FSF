from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
connection = sqlite3.connect(":memory:")
connection.execute("PRAGMA foreign_keys = ON")

migration_1 = (ROOT / "migrations" / "0001_initial.sql").read_text(encoding="utf-8")
migration_2 = (ROOT / "migrations" / "0002_auth_sessions_and_d1_photo_blobs.sql").read_text(encoding="utf-8")

connection.executescript(migration_1)
connection.execute(
    "INSERT INTO admin_users (id, email, role, active) VALUES (?, ?, 'primary_admin', 1)",
    ("developer-id", "developer@example.org"),
)
connection.execute(
    "INSERT INTO audit_events (id, actor_id, action) VALUES (?, ?, 'admin_created')",
    ("audit-before-migration", "developer-id"),
)
connection.commit()

connection.executescript(migration_2)

columns = {row[1] for row in connection.execute("PRAGMA table_info(admin_users)")}
assert {"access_key_hash", "access_key_rotated_at", "last_login_at"} <= columns
photo_columns = {row[1] for row in connection.execute("PRAGMA table_info(photos)")}
assert {"image_bytes", "developer_only"} <= photo_columns
session_columns = {row[1] for row in connection.execute("PRAGMA table_info(auth_sessions)")}
assert {"token_hash", "expires_at", "revoked_at"} <= session_columns

old_audit = connection.execute(
    "SELECT action FROM audit_events WHERE id = ?", ("audit-before-migration",)
).fetchone()
assert old_audit == ("admin_created",)

connection.execute(
    "INSERT INTO audit_events (id, actor_id, action, target_admin_id) VALUES (?, ?, ?, ?)",
    ("audit-key-rotated", "developer-id", "admin_key_rotated", "developer-id"),
)

jpeg_bytes = b"\xff\xd8\xff\xd9"
connection.execute(
    """
    INSERT INTO photos (
      id, object_key, mime_type, file_size_bytes, width_px, height_px,
      caption, alt_text, status, consent_confirmed, created_by, updated_by,
      created_at, updated_at, image_bytes, developer_only
    ) VALUES (?, ?, 'image/jpeg', ?, 1, 1, '', '', 'draft', 0, ?, ?, ?, ?, ?, 1)
    """,
    (
        "photo-id", "d1/photo-id.jpg", len(jpeg_bytes), "developer-id", "developer-id",
        "2026-12-25T00:00:00.000Z", "2026-12-25T00:00:00.000Z", sqlite3.Binary(jpeg_bytes),
    ),
)
stored = connection.execute(
    "SELECT image_bytes, developer_only FROM photos WHERE id = ?", ("photo-id",)
).fetchone()
assert stored[0] == jpeg_bytes
assert stored[1] == 1

try:
    connection.execute(
        """
        INSERT INTO photos (
          id, object_key, mime_type, file_size_bytes, width_px, height_px,
          status, consent_confirmed, created_by, updated_by, image_bytes
        ) VALUES (?, ?, 'image/jpeg', 5, 1, 1, 'draft', 0, ?, ?, ?)
        """,
        ("size-mismatch", "d1/size-mismatch.jpg", "developer-id", "developer-id", sqlite3.Binary(jpeg_bytes)),
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("D1 photo trigger must reject file_size_bytes different from BLOB length")

try:
    connection.execute(
        """
        INSERT INTO photos (
          id, object_key, mime_type, file_size_bytes, width_px, height_px,
          status, consent_confirmed, created_by, updated_by, image_bytes
        ) VALUES (?, ?, 'image/jpeg', 500000, 1, 1, 'draft', 0, ?, ?, ?)
        """,
        ("bad-photo", "d1/bad.jpg", "developer-id", "developer-id", sqlite3.Binary(b"x" * 500000)),
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("D1 photo blob trigger must reject 500,000 bytes")

try:
    connection.execute(
        """
        INSERT INTO photos (
          id, object_key, mime_type, file_size_bytes, width_px, height_px,
          status, consent_confirmed, created_by, updated_by
        ) VALUES (?, ?, 'image/jpeg', 4, 1, 1, 'draft', 0, ?, ?)
        """,
        ("no-blob", "d1/no-blob.jpg", "developer-id", "developer-id"),
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("D1 photo blob trigger must reject NULL image bytes")

try:
    connection.execute("UPDATE audit_events SET action = 'photo_updated' WHERE id = 'audit-key-rotated'")
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Audit events must remain append-only")

connection.commit()
connection.close()
print("D1 migration, photo BLOB constraints and audit immutability tests passed.")
