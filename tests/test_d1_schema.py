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

    # Role cardinality constraints.
    db.execute(
        "INSERT INTO admin_users(id,email,role) VALUES(?,?,?)",
        ("p1", "primary@example.org", "primary_admin"),
    )

    expect_integrity_error(
        db,
        "INSERT INTO admin_users(id,email,role,active) VALUES(?,?,?,?)",
        ("p-inactive", "inactive@example.org", "primary_admin", 0),
        "inactive primary administrator unexpectedly accepted",
    )
    expect_integrity_error(
        db,
        "INSERT INTO admin_users(id,email,role) VALUES(?,?,?)",
        ("p2", "second@example.org", "primary_admin"),
        "second primary admin unexpectedly accepted",
    )

    for i in range(1, 4):
        db.execute(
            "INSERT INTO admin_users(id,email,role) VALUES(?,?,?)",
            (f"t{i}", f"tech{i}@example.org", "technical_admin"),
        )
    expect_integrity_error(
        db,
        "INSERT INTO admin_users(id,email,role) VALUES(?,?,?)",
        ("t4", "tech4@example.org", "technical_admin"),
        "fourth technical admin unexpectedly accepted",
    )

    # The role/active lookup index must be present for server-side role checks.
    indexes = {row[1] for row in db.execute("PRAGMA index_list('admin_users')")}
    assert "admin_users_role_active" in indexes

    # Photo and audit relations point to immutable IDs, never mutable email addresses.
    db.execute(
        "INSERT INTO photos(id,object_key,mime_type,file_size_bytes,width_px,height_px,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?)",
        ("photo1", "private/photo1.jpg", "image/jpeg", 280000, 1200, 900, "p1", "p1"),
    )
    db.execute(
        "INSERT INTO audit_events(id,actor_id,action,photo_id) VALUES(?,?,?,?)",
        ("event1", "p1", "photo_uploaded", "photo1"),
    )

    db.execute(
        "INSERT INTO audit_events(id,actor_id,action,target_admin_id) VALUES(?,?,?,?)",
        ("event-admin-created", "p1", "admin_created", "t1"),
    )
    assert db.execute(
        "SELECT target_admin_id FROM audit_events WHERE id='event-admin-created'"
    ).fetchone()[0] == "t1"
    expect_integrity_error(
        db,
        "INSERT INTO audit_events(id,actor_id,action,target_admin_id) VALUES(?,?,?,?)",
        ("event-bad-target", "p1", "admin_created", "not-an-admin"),
        "audit event unexpectedly accepted an unknown target administrator",
    )
    expect_integrity_error(
        db,
        "INSERT INTO photos(id,object_key,mime_type,file_size_bytes,width_px,height_px,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?)",
        ("photo-invalid", "private/invalid.jpg", "image/jpeg", 280000, 1200, 900, "primary@example.org", "p1"),
        "photo unexpectedly accepted an email address instead of an admin ID",
    )

    # Administrator IDs are immutable even though email addresses may change.
    expect_integrity_error(
        db,
        "UPDATE admin_users SET id=? WHERE id=?",
        ("p1-renamed", "p1"),
        "administrator ID unexpectedly changed",
    )

    # Changing an admin email must not break historical photo ownership or audit records.
    db.execute(
        "UPDATE admin_users SET email=? WHERE id=?",
        ("new-primary@example.org", "p1"),
    )
    assert db.execute(
        "SELECT created_by, updated_by FROM photos WHERE id='photo1'"
    ).fetchone() == ("p1", "p1")
    assert db.execute(
        "SELECT actor_id FROM audit_events WHERE id='event1'"
    ).fetchone()[0] == "p1"


    # D1 also rejects oversized or oversized-dimension derivatives.
    expect_integrity_error(
        db,
        "INSERT INTO photos(id,object_key,mime_type,file_size_bytes,width_px,height_px,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?)",
        ("photo-too-large", "private/large.jpg", "image/jpeg", 500000, 1200, 900, "p1", "p1"),
        "photo at or above 500,000 bytes unexpectedly accepted",
    )
    expect_integrity_error(
        db,
        "INSERT INTO photos(id,object_key,mime_type,file_size_bytes,width_px,height_px,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?)",
        ("photo-too-wide", "private/wide.jpg", "image/jpeg", 280000, 1201, 900, "p1", "p1"),
        "photo wider than 1,200 pixels unexpectedly accepted",
    )

    expect_integrity_error(
        db,
        "INSERT INTO photos(id,object_key,mime_type,file_size_bytes,width_px,height_px,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?)",
        ("photo-too-many-pixels", "private/huge.jpg", "image/jpeg", 280000, 1200, 10001, "p1", "p1"),
        "photo above the 12-megapixel limit unexpectedly accepted",
    )

    # Publishing requires both consent confirmation and descriptive alt text.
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
        ("Photo descriptive", "2026-12-24T00:00:00Z"),
    )
    assert db.execute(
        "SELECT status FROM photos WHERE id='photo1'"
    ).fetchone()[0] == "published"

    # The primary administrator cannot be demoted or disabled, and admin rows cannot be deleted.
    expect_integrity_error(
        db,
        "UPDATE admin_users SET active=0 WHERE id='p1'",
        (),
        "primary administrator unexpectedly disabled",
    )

    expect_integrity_error(
        db,
        "UPDATE admin_users SET role='primary_admin', active=0 WHERE id='t1'",
        (),
        "inactive primary administrator created by role update",
    )
    expect_integrity_error(
        db,
        "UPDATE admin_users SET role='technical_admin' WHERE id='p1'",
        (),
        "primary administrator unexpectedly demoted",
    )
    expect_integrity_error(
        db,
        "DELETE FROM admin_users WHERE id='p1'",
        (),
        "administrator row unexpectedly deleted",
    )

    # A newly inserted photo must enter as a draft, never directly as published.
    expect_integrity_error(
        db,
        "INSERT INTO photos(id,object_key,mime_type,file_size_bytes,width_px,height_px,caption,alt_text,status,consent_confirmed,created_by,updated_by,published_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("photo-direct", "private/direct.jpg", "image/jpeg", 280000, 1200, 900, "", "Photo descriptive", "published", 1, "p1", "p1", "2026-12-24T00:00:00Z"),
        "new photo unexpectedly inserted directly as published",
    )

    # Return to draft to verify that publication cannot omit its timestamp.
    db.execute("UPDATE photos SET status='draft',published_at=NULL WHERE id='photo1'")

    # Publication requires an explicit timestamp; draft rows must not carry one.
    expect_integrity_error(
        db,
        "UPDATE photos SET status='published',consent_confirmed=1,alt_text=? WHERE id='photo1'",
        ("Photo descriptive",),
        "published photo without published_at unexpectedly accepted",
    )
    db.execute(
        "UPDATE photos SET status='published',consent_confirmed=1,alt_text=?,published_at=? WHERE id='photo1'",
        ("Photo descriptive", "2026-12-24T00:00:00Z"),
    )
    # Unpublishing removes the publication timestamp and forces consent to be reconfirmed.
    db.execute(
        "UPDATE photos SET status='draft',published_at=NULL,consent_confirmed=0 WHERE id='photo1'"
    )
    assert db.execute(
        "SELECT status,consent_confirmed,published_at FROM photos WHERE id='photo1'"
    ).fetchone() == ("draft", 0, None)
    db.execute(
        "INSERT INTO audit_events (id,actor_id,action,photo_id) VALUES(?,?,?,?)",
        ("event-unpublished", "p1", "photo_unpublished", "photo1"),
    )

    expect_integrity_error(
        db,
        "UPDATE photos SET id='photo1-renamed' WHERE id='photo1'",
        (),
        "photo ID unexpectedly changed",
    )

    # Audit history is append-only.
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
    "D1 schema tests passed: role limits, protected primary admin, stable IDs, append-only audit, "
    "draft-first publication, optimized-image size/dimensions, consent and alt-text guards."
)
