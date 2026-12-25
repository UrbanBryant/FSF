const COOKIE_NAME = "__Host-fsf_session";
const SESSION_SECONDS = 12 * 60 * 60;

export async function sha256Hex(value) {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

export function constantTimeEqual(left, right) {
  const a = String(left || "");
  const b = String(right || "");
  const length = Math.max(a.length, b.length);
  let difference = a.length ^ b.length;
  for (let index = 0; index < length; index += 1) {
    difference |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
  }
  return difference === 0;
}

export function generateSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function getCookie(request, name = COOKIE_NAME) {
  const header = request.headers.get("cookie") || "";
  for (const item of header.split(";")) {
    const separator = item.indexOf("=");
    if (separator < 0) continue;
    if (item.slice(0, separator).trim() === name) return item.slice(separator + 1).trim();
  }
  return "";
}

export function sessionCookie(token) {
  return COOKIE_NAME + "=" + token + "; Path=/; Max-Age=" + SESSION_SECONDS +
    "; Secure; HttpOnly; SameSite=Strict";
}

export function clearSessionCookie() {
  return COOKIE_NAME + "=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict";
}

export async function createSession(db, adminId) {
  const token = generateSecret();
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_SECONDS * 1000).toISOString();
  await db.prepare(
    "INSERT INTO auth_sessions (id, admin_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(crypto.randomUUID(), adminId, tokenHash, now.toISOString(), expiresAt).run();
  return { token, tokenHash, expiresAt };
}

export async function findSession(request, db) {
  const token = getCookie(request);
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return null;
  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();
  const row = await db.prepare(
    "SELECT s.id AS session_id, s.token_hash, a.id, a.email, a.role " +
    "FROM auth_sessions s INNER JOIN admin_users a ON a.id = s.admin_id " +
    "WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND a.active = 1 LIMIT 1"
  ).bind(tokenHash, now).first();
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    sessionId: row.session_id,
    tokenHash: row.token_hash
  };
}

export function accessKeyHash(accessKey) {
  return sha256Hex(accessKey);
}

export function isDeveloper(admin) {
  return Boolean(admin && admin.role === "primary_admin");
}

export const SESSION_SECONDS_LIFETIME = SESSION_SECONDS;


export function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  return Boolean(origin && origin === new URL(request.url).origin);
}

export async function readJsonBody(request, maxBytes = 4096) {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > maxBytes) {
    const error = new Error("Request body too large");
    error.code = "REQUEST_TOO_LARGE";
    throw error;
  }
  const reader = request.body?.getReader();
  if (!reader) {
    const error = new Error("Missing request body");
    error.code = "INVALID_REQUEST_BODY";
    throw error;
  }
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      const error = new Error("Request body too large");
      error.code = "REQUEST_TOO_LARGE";
      throw error;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    const error = new Error("Invalid JSON body");
    error.code = "INVALID_JSON";
    throw error;
  }
}
