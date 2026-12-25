import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const reset = await readFile(new URL("../functions/api/admin/admins/[id]/password.js", import.meta.url), "utf8");
const removeAdmin = await readFile(new URL("../functions/api/admin/admins/[id]/permanent.js", import.meta.url), "utf8");
const adminRoute = await readFile(new URL("../functions/api/admin/admins/[id].js", import.meta.url), "utf8");
const adminList = await readFile(new URL("../functions/api/admin/admins/index.js", import.meta.url), "utf8");
const sessions = await readFile(new URL("../functions/api/admin/admins/[id]/sessions.js", import.meta.url), "utf8");
const migration = await readFile(new URL("../migrations/0001_initial.sql", import.meta.url), "utf8");
const ui = await readFile(new URL("../site/admin/admin.js", import.meta.url), "utf8");
const html = await readFile(new URL("../site/admin/index.html", import.meta.url), "utf8");

assert.ok(reset.includes("isDeveloper"), "Only the developer can reset an administrator password");
assert.ok(reset.includes("validPassword"), "Reset password must be validated");
assert.ok(reset.includes("DELETE FROM admin_sessions"), "Password reset must revoke all sessions");
assert.ok(reset.includes("admin_password_reset"), "Password reset must be audited");
assert.ok(reset.includes("target.role !== \\"admin\\""), "Developer account must not be reset through admin UI");

assert.ok(sessions.includes("isDeveloper"), "Session access must be developer-only");
assert.ok(sessions.includes("admin_sessions_revoked"), "Session revocation must be audited");
assert.ok(sessions.includes("DELETE FROM admin_sessions"), "Revocation must invalidate sessions in D1");
assert.ok(sessions.includes("target.role !== \\"admin\\""), "Only admin sessions are managed through this route");
assert.ok(sessions.includes("context.env.DB.batch(["), "Session deletion and audit insertion must share one atomic D1 batch");
assert.ok(!/DELETE FROM admin_sessions[\\s\\S]*?\\.run\\(\\)[\\s\\S]*?admin_sessions_revoked/.test(sessions), "Session revocation must not use separate non-atomic writes");

assert.ok(migration.includes("'admin_password_reset'"), "D1 audit enum must accept password reset events");
assert.ok(migration.includes("'admin_sessions_revoked'"), "D1 audit enum must accept session revocation events");

assert.ok(ui.includes("/password`"), "UI must expose developer password reset route");
assert.ok(ui.includes("/sessions`"), "UI must expose session revocation route");
assert.ok(ui.includes("Réinitialiser le mot de passe"), "UI must show reset control");
assert.ok(ui.includes("Révoquer toutes les sessions"), "UI must show revoke control");
assert.ok(html.includes("Changer mon mot de passe"), "Voluntary self-service password change remains available");

assert.ok(removeAdmin.includes("isDeveloper"), "Only developers can permanently remove administrator accounts");
assert.ok(removeAdmin.includes("target.role"), "Developer accounts cannot be removed through the admin-removal route");
assert.ok(removeAdmin.includes("context.params.id === actor.id"), "A developer cannot remove their own account");
assert.ok(removeAdmin.includes("admin_deleted"), "Account removal must be audited");
assert.ok(removeAdmin.includes("password_hash"), "Account removal must erase password credentials");
assert.ok(removeAdmin.includes("DELETE FROM admin_sessions"), "Account removal must revoke all sessions");
assert.ok(removeAdmin.includes("invalid.invalid"), "Account removal must anonymize the personal email");
assert.ok(adminRoute.includes("isDeveloper"), "Account deactivation remains developer-only");
assert.ok(adminList.includes("AS deleted"), "Admin list must identify anonymized deleted accounts");
assert.ok(ui.includes("/permanent"), "UI must expose developer-only account removal");
assert.ok(ui.includes("Supprimer définitivement le compte"), "UI must show account removal control");
assert.ok(migration.includes("admin_deleted"), "D1 audit enum must accept account deletion events");
assert.ok(migration.includes("developer_cannot_be_demoted_or_disabled"), "D1 must strictly prevent developer demotion or disabling");
assert.ok(migration.includes("developer_last_active_delete_guard"), "D1 must protect the last active developer from deletion");
assert.ok(!migration.includes("DROP TRIGGER IF EXISTS developer_cannot_be_demoted_or_disabled"), "Fresh installs must not weaken strict developer protection");
assert.ok(!migration.includes("DROP TRIGGER IF EXISTS admin_users_no_delete"), "Fresh-install migration must not drop unrelated legacy triggers");

console.log("Admin security tests passed: developer-only password reset, atomic session revocation, audit logging and UI controls.");
