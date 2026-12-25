import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const reset = await readFile(new URL("../functions/api/admin/admins/[id]/password.js", import.meta.url), "utf8");
const sessions = await readFile(new URL("../functions/api/admin/admins/[id]/sessions.js", import.meta.url), "utf8");
const migration = await readFile(new URL("../migrations/0001_initial.sql", import.meta.url), "utf8");
const ui = await readFile(new URL("../site/admin/admin.js", import.meta.url), "utf8");
const html = await readFile(new URL("../site/admin/index.html", import.meta.url), "utf8");

assert.ok(reset.includes("isDeveloper"), "Only the developer can reset an administrator password");
assert.ok(reset.includes("validPassword"), "Reset password must be validated");
assert.ok(reset.includes("DELETE FROM admin_sessions"), "Password reset must revoke all sessions");
assert.ok(reset.includes("admin_password_reset"), "Password reset must be audited");
assert.ok(reset.includes("target.role !== \"admin\""), "Developer account must not be reset through admin UI");

assert.ok(sessions.includes("isDeveloper"), "Session access must be developer-only");
assert.ok(sessions.includes("admin_sessions_revoked"), "Session revocation must be audited");
assert.ok(sessions.includes("DELETE FROM admin_sessions"), "Revocation must invalidate sessions in D1");
assert.ok(sessions.includes("target.role !== \"admin\""), "Only admin sessions are managed through this route");

assert.ok(migration.includes("'admin_password_reset'"), "D1 audit enum must accept password reset events");
assert.ok(migration.includes("'admin_sessions_revoked'"), "D1 audit enum must accept session revocation events");

assert.ok(ui.includes("/password`"), "UI must expose developer password reset route");
assert.ok(ui.includes("/sessions`"), "UI must expose session revocation route");
assert.ok(ui.includes("Réinitialiser le mot de passe"), "UI must show reset control");
assert.ok(ui.includes("Révoquer toutes les sessions"), "UI must show revoke control");
assert.ok(html.includes("Changer mon mot de passe"), "Voluntary self-service password change remains available");

console.log("Admin security tests passed: developer-only password reset, session revocation, audit logging and UI controls.");
