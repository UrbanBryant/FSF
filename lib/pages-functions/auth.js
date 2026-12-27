import { json, newId } from "./http.js";
const SESSION_COOKIE = "__Host-fsf_admin_session";
const SESSION_SECONDS = 12 * 60 * 60;
const PBKDF2_ITERATIONS = 310000;
function b64url(bytes) {
  let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function fromB64url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")), c => c.charCodeAt(0));
}
async function digest(bytes) { return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)); }
async function derivePassword(password, salt, iterations = PBKDF2_ITERATIONS) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
}
export async function createPasswordRecord(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)); const hash = await derivePassword(password, salt);
  return { salt: b64url(salt), hash: b64url(hash), iterations: PBKDF2_ITERATIONS };
}

// Diagnostic result is internal only: callers must never return its reason to a client.
export async function verifyPasswordDiagnostic(password, record) {
  try {
    const actual = await derivePassword(password, fromB64url(record.password_salt), Number(record.password_iterations));
    const expected = fromB64url(record.password_hash);
    if (actual.length !== expected.length) return { valid: false, reason: "derived_length_mismatch" };
    let mismatch = 0; for (let i = 0; i < actual.length; i++) mismatch |= actual[i] ^ expected[i];
    return mismatch === 0
      ? { valid: true, reason: "match" }
      : { valid: false, reason: "hash_mismatch" };
  } catch {
    return { valid: false, reason: "crypto_or_record_error" };
  }
}
export async function verifyPassword(password, record) {
  return (await verifyPasswordDiagnostic(password, record)).valid;
}
export async function hashToken(token) { return b64url(await digest(new TextEncoder().encode(token))); }
export function cookieHeader(token, maxAge = SESSION_SECONDS) { return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`; }
export function clearCookieHeader() { return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`; }
export function getCookie(request, name = SESSION_COOKIE) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) { const index = part.indexOf("="); if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim(); }
  return null;
}
export async function readSession(context) {
  const token = getCookie(context.request); if (!token || token.length < 32 || token.length > 256) return null;
  const tokenHash = await hashToken(token);
  const row = await context.env.DB.prepare("SELECT a.id, a.email, a.role FROM admin_sessions s JOIN admin_users a ON a.id = s.admin_id WHERE s.token_hash = ? AND s.expires_at > ? AND a.active = 1 LIMIT 1").bind(tokenHash, new Date().toISOString()).first();
  return row || null;
}
export async function createSession(context, adminId) {
  await context.env.DB.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").bind(new Date().toISOString()).run();
  await context.env.DB.prepare("DELETE FROM admin_sessions WHERE admin_id = ? AND id IN (SELECT id FROM admin_sessions WHERE admin_id = ? ORDER BY created_at DESC LIMIT -1 OFFSET 3)").bind(adminId, adminId).run();
  const token = b64url(crypto.getRandomValues(new Uint8Array(32))); const now = new Date();
  const expires = new Date(now.getTime() + SESSION_SECONDS * 1000).toISOString();
  await context.env.DB.prepare("INSERT INTO admin_sessions (id, admin_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").bind(newId(), adminId, await hashToken(token), expires).run();
  return { token, expires };
}
export async function rateLimitKey(email, ip, env) {
  const pepper = String(env.AUTH_RATE_LIMIT_PEPPER || "");
  if (pepper.length < 32) throw new Error("AUTH_RATE_LIMIT_PEPPER must contain at least 32 characters");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${email}| ${ip}`));
  return b64url(new Uint8Array(signature));
}
export function validPassword(password) { return typeof password === "string" && password.length >= 12 && password.length <= 256; }
export function validEmail(email) { return typeof email === "string" && email.length <= 254 && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email); }
export { json, newId, SESSION_SECONDS };
