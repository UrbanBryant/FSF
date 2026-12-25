import { json } from "../../../lib/pages-functions/http.js";
import {
  accessKeyHash,
  constantTimeEqual,
  createSession,
  isSameOrigin,
  readJsonBody,
  sha256Hex,
  sessionCookie
} from "../../../lib/pages-functions/auth.js";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;

async function registerFailure(db, ipHash, now) {
  await db.prepare("DELETE FROM auth_login_attempts WHERE updated_at <= ?")
    .bind(new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()).run();
  const current = await db.prepare(
    "SELECT failures, window_started_at FROM auth_login_attempts WHERE ip_hash = ? LIMIT 1"
  ).bind(ipHash).first();
  const started = current ? Date.parse(current.window_started_at) : 0;
  const activeWindow = Boolean(current && Number.isFinite(started) && now.getTime() - started < WINDOW_MS);
  const failures = activeWindow ? Number(current.failures || 0) + 1 : 1;
  const windowStarted = activeWindow ? current.window_started_at : now.toISOString();
  await db.prepare(
    "INSERT INTO auth_login_attempts (ip_hash, failures, window_started_at, updated_at) VALUES (?, ?, ?, ?) " +
    "ON CONFLICT(ip_hash) DO UPDATE SET failures = excluded.failures, " +
    "window_started_at = excluded.window_started_at, updated_at = excluded.updated_at"
  ).bind(ipHash, failures, windowStarted, now.toISOString()).run();
}

export async function onRequestPost(context) {
  const request = context.request;
  if (!isSameOrigin(request)) return json({ error: "Origine de requête non autorisée." }, 403);
  if (!context.env.DB) return json({ error: "Service d'administration indisponible." }, 503);

  let body;
  try {
    body = await readJsonBody(request, 4096);
  } catch (error) {
    return json(
      { error: error.code === "REQUEST_TOO_LARGE" ? "Requête trop volumineuse." : "Requête invalide." },
      error.code === "REQUEST_TOO_LARGE" ? 413 : 400
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Requête invalide." }, 400);
  const email = String(body.email || "").trim().toLowerCase();
  const accessKey = String(body.access_key || "");
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      accessKey.length < 40 || accessKey.length > 50) {
    return json({ error: "Identifiants invalides." }, 400);
  }

  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const ipHash = await sha256Hex(ip);
  const now = new Date();
  const attempt = await context.env.DB.prepare(
    "SELECT failures, window_started_at FROM auth_login_attempts WHERE ip_hash = ? LIMIT 1"
  ).bind(ipHash).first();

  if (attempt) {
    const started = Date.parse(attempt.window_started_at);
    if (Number.isFinite(started) && now.getTime() - started < WINDOW_MS &&
        Number(attempt.failures || 0) >= MAX_FAILURES) {
      return json({ error: "Trop de tentatives. Réessayez dans 15 minutes." }, 429, { "retry-after": "900" });
    }
  }

  const admin = await context.env.DB.prepare(
    "SELECT id, email, role, active, access_key_hash FROM admin_users WHERE email = ? COLLATE NOCASE LIMIT 1"
  ).bind(email).first();

  const candidateHash = await accessKeyHash(accessKey);
  const storedHash = admin && admin.access_key_hash ? admin.access_key_hash : "0".repeat(64);
  const validKey = constantTimeEqual(candidateHash, storedHash);

  if (!admin || admin.active !== 1 || !validKey) {
    await registerFailure(context.env.DB, ipHash, now);
    return json({ error: "Identifiants incorrects ou compte désactivé." }, 401);
  }

  await context.env.DB.batch([
    context.env.DB.prepare("DELETE FROM auth_login_attempts WHERE ip_hash = ?").bind(ipHash),
    context.env.DB.prepare("DELETE FROM auth_login_attempts WHERE updated_at <= ?")
      .bind(new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()),
    context.env.DB.prepare("DELETE FROM auth_sessions WHERE expires_at <= ? OR revoked_at IS NOT NULL")
      .bind(now.toISOString()),
    context.env.DB.prepare("UPDATE admin_users SET last_login_at = ? WHERE id = ?")
      .bind(now.toISOString(), admin.id)
  ]);

  const session = await createSession(context.env.DB, admin.id);
  return json({ success: true, role: admin.role }, 200, { "set-cookie": sessionCookie(session.token) });
}
