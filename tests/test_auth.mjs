import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isDeveloper, isAdmin, canManageAdmins } from "../lib/pages-functions/http.js";
import {
  createPasswordRecord,
  verifyPassword,
  verifyPasswordDiagnostic,
  cookieHeader,
  clearCookieHeader,
  rateLimitKey,
  validEmail,
  validPassword
} from "../lib/pages-functions/auth.js";

assert.equal(isDeveloper({ role: "developer" }), true);
assert.equal(isDeveloper({ role: "admin" }), false);
assert.equal(isAdmin({ role: "admin" }), true);
assert.equal(isAdmin({ role: "developer" }), false);
assert.equal(canManageAdmins({ role: "developer" }), true);
assert.equal(canManageAdmins({ role: "admin" }), true);
assert.equal(canManageAdmins({ role: "editor" }), false);

const password = "FSF-Strong-Password-2026!";
const record = await createPasswordRecord(password);
assert.equal(record.iterations, 310000);
assert.ok(record.salt.length >= 20);
assert.ok(record.hash.length >= 40);
assert.equal(await verifyPassword(password, {
  password_salt: record.salt,
  password_hash: record.hash,
  password_iterations: record.iterations
}), true);
assert.equal(await verifyPassword("wrong-password", {
  password_salt: record.salt,
  password_hash: record.hash,
  password_iterations: record.iterations
}), false);

assert.deepEqual(await verifyPasswordDiagnostic(password, {
  password_salt: record.salt,
  password_hash: record.hash,
  password_iterations: record.iterations
}), { valid: true, reason: "match" });
assert.deepEqual(await verifyPasswordDiagnostic("wrong-password", {
  password_salt: record.salt,
  password_hash: record.hash,
  password_iterations: record.iterations
}), { valid: false, reason: "hash_mismatch" });
assert.deepEqual(await verifyPasswordDiagnostic(password, {
  password_salt: "invalid-base64!",
  password_hash: record.hash,
  password_iterations: record.iterations
}), { valid: false, reason: "crypto_or_record_error" });

const second = await createPasswordRecord(password);
assert.notEqual(record.salt, second.salt);
assert.notEqual(record.hash, second.hash);
assert.equal(validPassword(password), true);
assert.equal(validPassword("short"), false);
assert.equal(validEmail("admin@example.org"), true);
assert.equal(validEmail("not-an-email"), false);

const cookie = cookieHeader("random-session-token");
for (const marker of ["__Host-fsf_admin_session=", "HttpOnly", "Secure", "SameSite=Strict", "Path=/", "Max-Age=43200"]) {
  assert.ok(cookie.includes(marker), `Missing cookie security attribute: ${marker}`);
}
assert.ok(clearCookieHeader().includes("Max-Age=0"));

const pepper = "local-test-pepper-value-at-least-32-characters";
const keyA = await rateLimitKey("admin@example.org", "192.0.2.1", { AUTH_RATE_LIMIT_PEPPER: pepper });
const keyB = await rateLimitKey("admin@example.org", "192.0.2.2", { AUTH_RATE_LIMIT_PEPPER: pepper });
const keyC = await rateLimitKey("other@example.org", "192.0.2.1", { AUTH_RATE_LIMIT_PEPPER: pepper });
assert.notEqual(keyA, keyB);
assert.notEqual(keyA, keyC);
await assert.rejects(() => rateLimitKey("admin@example.org", "192.0.2.1", { AUTH_RATE_LIMIT_PEPPER: "too-short" }));

const authSource = await readFile(new URL("../lib/pages-functions/auth.js", import.meta.url), "utf8");
const loginSource = await readFile(new URL("../functions/api/auth/login.js", import.meta.url), "utf8");
assert.ok(loginSource.includes("lower(trim(email)) = ?"), "Login lookup must normalize stored email whitespace");
assert.ok(loginSource.includes("FSF_AUTH_DIAG"), "Login failures must emit safe diagnostic stage markers");
assert.ok(!loginSource.includes("password: password"), "Diagnostic logging must not include the submitted password");
assert.ok(authSource.includes("LIMIT -1 OFFSET 3"), "Session cleanup must leave at most three existing sessions before creating the fourth");
assert.ok(!authSource.includes("LIMIT -1 OFFSET 4"), "Session cleanup must not allow a fifth session");

console.log("Authentication tests passed: PBKDF2, per-user salt, password validation, secure cookie, keyed login throttling and four-session cap.");
