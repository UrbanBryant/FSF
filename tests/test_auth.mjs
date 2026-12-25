import assert from "node:assert/strict";
import {
  createSession,
  constantTimeEqual,
  generateSecret,
  sha256Hex,
  sessionCookie,
  clearSessionCookie,
  readJsonBody
} from "../lib/pages-functions/auth.js";

const first = generateSecret();
const second = generateSecret();
assert.match(first, /^[A-Za-z0-9_-]{43}$/);
assert.match(second, /^[A-Za-z0-9_-]{43}$/);
assert.notEqual(first, second);

const digest = await sha256Hex(first);
assert.match(digest, /^[a-f0-9]{64}$/);
assert.equal(await sha256Hex(first), digest);
assert.notEqual(digest, first);

assert.equal(constantTimeEqual("abc", "abc"), true);
assert.equal(constantTimeEqual("abc", "abd"), false);
assert.equal(constantTimeEqual("abc", "abcd"), false);

const insertCalls = [];
const fakeDb = {
  prepare(sql) {
    return {
      bind(...values) {
        insertCalls.push({ sql, values });
        return { run: async () => ({ success: true }) };
      }
    };
  }
};
const session = await createSession(fakeDb, "developer-id");
assert.match(session.token, /^[A-Za-z0-9_-]{43}$/);
assert.equal(session.tokenHash, await sha256Hex(session.token));
assert.equal(insertCalls.length, 1);
assert.equal(insertCalls[0].values[2], session.tokenHash);
assert.notEqual(insertCalls[0].values[2], session.token);

const cookie = sessionCookie(session.token);
assert.ok(cookie.startsWith("__Host-fsf_session="));
assert.ok(cookie.includes("Secure"));
assert.ok(cookie.includes("HttpOnly"));
assert.ok(cookie.includes("SameSite=Strict"));
assert.ok(cookie.includes("Path=/"));
assert.ok(clearSessionCookie().includes("Max-Age=0"));

const request = new Request("https://example.com/api/auth/login", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: "dev@example.org" })
});
assert.deepEqual(await readJsonBody(request, 4096), { email: "dev@example.org" });

const oversized = new Request("https://example.com/api/auth/login", {
  method: "POST",
  body: "x".repeat(64)
});
await assert.rejects(() => readJsonBody(oversized, 32), error => error.code === "REQUEST_TOO_LARGE");

console.log("Authentication key, session and bounded-body tests passed.");
