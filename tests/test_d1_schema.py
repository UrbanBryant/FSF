import sqlite3
from pathlib import Path
import tempfile


def expect_integrity_error(db, statement, params, message):
    try:
        db.execute(statement, params)
    except sqlite3.IntegrityError:
        return
    raise AssertionError(message)


migration = Path("migrations/0001_initial.sql").read_text(encoding="utf-8")
with tempfile.NamedTemporaryFile(suffix=".sqlite") as tmp:
    db = sqlite3.connect(tmp.name)
    db.execute("PRAGMA foreign_keys = ON")
    db.executescript(migration)

    # Exactly two roles exist: developer and administrator.
    db.execute(
        "INSERT INTO admin_users(id,email,role) VALUES(?,?,?)",
        ("dev1", "developer@example.org", "developer"),
    )
    db.execute(
        "INSERT INTO admin_users(id,email,role) VALUES(?,?,?)",
        ("admin1", "admin1@example.org", "admin"),
    )
    for i in range(2, 6):
        db.execute(
            "INSERT INTO admin_users(id,email,role) VALUES(?,?,?)",
            (f"admin{i}", f"admin{i}@example.org", "admin"),
        )
    expect_integrity_error(
        db,
        "INSERT INTO admin_users(id,email,role) VALUES(?,?,?)",
        ("bad-role", "bad@example.org", "editor"),
        "unsupported legacy role unexpectedly accepted",
    )
    expect_integrity_error(
        db,
        "UPDATE admin_users SET role='admin' WHERE id='dev1'",
        (),
        "developer unexpectedly demoted",
    )
    expect_integrity_error(
        db,
        "UPDATE admin_users SET active=0 WHERE id='dev1'",
        (),
        "developer unexpectedly disabled",
    )

    # Multiple developer accounts are supported; deleting one must leave another active.
    db.execute(
        "INSERT INTO admin_users(id,email,role) VALUES(?,?,?)",
        ("dev2", "developer2@example.org", "developer"),
    )
    assert db.execute("SELECT COUNT(*) FROM admin_users WHERE role='developer' AND active=1").fetchone()[0] == 2
    expect_integrity_error(
        db,
        "UPDATE admin_users SET role='admin' WHERE id='dev1'",
        (),
        "developer unexpectedly demoted while another developer was active",
    )
    expect_integrity_error(
        db,
        "UPDATE admin_users SET active=0 WHERE id='dev1'",
        (),
        "developer unexpectedly disabled while another developer was active",
    )
    db.execute("DELETE FROM admin_users WHERE id='dev2'")
    assert db.execute("SELECT COUNT(*) FROM admin_users WHERE role='developer' AND active=1").fetchone()[0] == 1

    indexes = {row[1] for row in db.execute("PRAGMA index_list('admin_users')")}
    assert "admin_users_role_active" in indexes

    # Stable IDs and audit attribution.
    db.execute(
        "INSERT INTO photos(id,object_key,mime_type,file_size_bytes,width_px,height_px,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?)",
        ("photo1", "d1:photo1", "image/jpeg", 280000, 1200, 900, "dev1", "dev1"),
    )
    db.execute(
        "INSERT INTO audit_events(id,actor_id,action,photo_id) VALUES(?,?,?,?)",
        ("event1", "dev1", "photo_uploaded", "photo1"),
    )
    db.execute(
        "INSERT INTO audit_events(id,actor_id,action,target_admin_id) VALUES(?,?,?,?)",
        ("event-admin-created", "dev1", "admin_created", "admin1"),
    )
    assert db.execute(
        "SELECT target_admin_id FROM audit_events WHERE id='event-admin-created'"
    ).fetchone()[0] == "admin1"

    expect_integrity_error(
        db,
        "INSERT INTO photos(id,object_key,mime_type,file_size_bytes,width_px,height_px,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?)",
        ("photo-invalid", "d1:invalid", "image/jpeg", 280000, 1200, 900, "admin1@example.org", "dev1"),
        "photo unexpectedly accepted an email address instead of an admin ID",
    )
    expect_integrity_error(
        db,
        "UPDATE admin_users SET id=? WHERE id=?",
        ("dev-renamed", "dev1"),
        "administrator ID unexpectedly changed",
    )

    db.execute("UPDATE admin_users SET email=? WHERE id=?", ("new-developer@example.org", "dev1"))
    assert db.execute("SELECT created_by, updated_by FROM photos WHERE id='photo1'").fetchone() == ("dev1", "dev1")
    assert db.execute("SELECT actor_id FROM audit_events WHERE id='event1'").fetchone()[0] == "dev1"

    # D1 keeps the derivative size/dimensions bounded.
    expect_integrity_error(
        db,
        "INSERT INTO photos(id,object_key,mime_type,file_size_bytes,width_px,height_px,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?)",
        ("photo-too-large", "d1:large", "image/jpeg", 500000, 1200, 900, "dev1", "dev1"),
        "photo at or above 500,000 bytes unexpectedly accepted",
    )
    expect_integrity_error(
        db,
        "INSERT INTO photos(id,object_key,mime_type,file_size_bytes,width_px,height_px,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?)",
        ("photo-too-wide", "d1:wide", "image/jpeg", 280000, 1201, 900, "dev1", "dev1"),
        "photo wider than 1,200 pixels unexpectedly accepted",
    )
    expect_integrity_error(
        db,
        "INSERT INTO photos(id,object_key,mime_type,file_size_bytes,width_px,height_px,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?)",
        ("photo-too-many-pixels", "d1:huge", "image/jpeg", 280000, 1200, 10001, "dev1", "dev1"),
        "photo above the 12-megapixel limit unexpectedly accepted",
    )

    # Draft-first publication requires consent, alt text and a timestamp.
    expect_integrity_error(
        db,
        "UPDATE photos SET status='published' WHERE id='photo1'",
        (),
        "photo without consent unexpectedly published",
    )
    expect_integrity_error(
        db,
        "UPDATE photos SET status='published',consent_confirmed=1 WHERE id='photo1'",
        (),
        "photo without alt text unexpectedly published",
    )
    db.execute(
        "UPDATE photos SET status='published',consent_confirmed=1,alt_text=?,published_at=? WHERE id='photo1'",
        ("Photo descriptive", "2026-12-25T00:00:00Z"),
    )
    assert db.execute("SELECT status FROM photos WHERE id='photo1'").fetchone()[0] == "published"

    # An ordinary removal preserves the image, metadata and consent for developer review.
    db.execute(
        "UPDATE photos SET status='draft',developer_review_required=1,published_at=NULL WHERE id='photo1'"
    )
    state = db.execute(
        "SELECT status,developer_review_required,consent_confirmed,alt_text,published_at FROM photos WHERE id='photo1'"
    ).fetchone()
    assert state == ("draft", 1, 1, "Photo descriptive", None)

    # A developer may approve and republish the retained draft by clearing its review flag.
    db.execute(
        "UPDATE photos SET status='published',developer_review_required=0,published_at=? WHERE id='photo1'",
        ("2026-12-25T01:00:00Z",),
    )
    assert db.execute(
        "SELECT status,developer_review_required FROM photos WHERE id='photo1'"
    ).fetchone() == ("published", 0)

    expect_integrity_error(
        db,
        "UPDATE photos SET developer_review_required=1 WHERE id='photo1'",
        (),
        "photo flagged for developer review unexpectedly remained publicly published",
    )

    # The last active developer cannot be deactivated or deleted.
    expect_integrity_error(
        db,
        "UPDATE admin_users SET active=0 WHERE id='dev1'",
        (),
        "the last active developer unexpectedly became inactive",
    )
    expect_integrity_error(
        db,
        "DELETE FROM admin_users WHERE id='dev1'",
        (),
        "the last active developer unexpectedly was deleted",
    )

    # Account removal through the developer-only API is logical: credentials are erased
    # while the row remains to preserve immutable audit/photo foreign-key references.
    db.execute(
        "UPDATE admin_users SET email=?,active=0,password_salt='',password_hash='' WHERE id=?",
        ("deleted+admin1@invalid.invalid", "admin1"),
    )
    assert db.execute(
        "SELECT active,email,password_hash FROM admin_users WHERE id='admin1'"
    ).fetchone() == (0, "deleted+admin1@invalid.invalid", "")
    assert db.execute(
        "SELECT target_admin_id FROM audit_events WHERE id='event-admin-created'"
    ).fetchone()[0] == "admin1"
    db.execute(
        "INSERT INTO audit_events(id,actor_id,action,target_admin_id) VALUES(?,?,?,?)",
        ("event-admin-deleted", "dev1", "admin_deleted", "admin1"),
    )
    assert db.execute(
        "SELECT action,target_admin_id FROM audit_events WHERE id='event-admin-deleted'"
    ).fetchone() == ("admin_deleted", "admin1")

    # New photo rows must begin as drafts.
    expect_integrity_error(
        db,
        "INSERT INTO photos(id,object_key,mime_type,file_size_bytes,width_px,height_px,alt_text,status,consent_confirmed,created_by,updated_by,published_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
        ("photo-direct", "d1:direct", "image/jpeg", 280000, 1200, 900, "Photo descriptive", "published", 1, "dev1", "dev1", "2026-12-25T00:00:00Z"),
        "new photo unexpectedly inserted directly as published",
    )

    # Audit entries remain append-only.
    db.execute(
        "INSERT INTO audit_events(id,actor_id,action,photo_id) VALUES(?,?,?,?)",
        ("event-sent-dev", "admin1", "photo_sent_to_developer", "photo1"),
    )
    expect_integrity_error(
        db,
        "UPDATE audit_events SET action='photo_updated' WHERE id='event1'",
        (),
        "audit event unexpectedly modified",
    )
    expect_integrity_error(
        db,
        "DELETE FROM audit_events WHERE id='event1'",
        (),
        "audit event unexpectedly deleted",
    )

    db.close()

print(
    "D1 schema tests passed: developer/admin roles, protected developer account, "
    "developer-review draft retention, consent, image limits and append-only audit."
)
