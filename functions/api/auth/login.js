import { json, readJsonBody } from "../../../lib/pages-functions/http.js";
import { createSession, cookieHeader, rateLimitKey, validEmail, verifyPasswordDiagnostic } from "../../../lib/pages-functions/auth.js";
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
export async function onRequestPost(context) {
  if (!context.env.DB) return json({ error: "Base d'administration indisponible." }, 503);
  let body;
  try { body = await readJsonBody(context.request, 4096); }
  catch (error) { return json({ error: error.code === "REQUEST_TOO_LARGE" ? "Requête trop volumineuse." : "Identifiants invalides." }, error.code === "REQUEST_TOO_LARGE" ? 413 : 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Identifiants invalides." }, 400);
  const email = String(body.email || "").trim().toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  if (!validEmail(email) || password.length > 256) {
    console.warn("FSF_AUTH_DIAG", JSON.stringify({
      event: "login_input_rejected",
      reason: !validEmail(email) ? "invalid_email" : "password_too_long",
      ray: context.request.headers.get("cf-ray") || null
    }));
    return json({ error: "Adresse e-mail ou mot de passe incorrect." }, 401);
  }
  let key;
  try { key = await rateLimitKey(email, context.request.headers.get("CF-Connecting-IP") || "unknown", context.env); }
  catch { return json({ error: "La protection anti-tentatives n'est pas configurée." }, 503); }
  const now = Date.now();
  await context.env.DB.prepare("DELETE FROM auth_attempts WHERE window_started < ?").bind(new Date(now - 24 * 60 * 60 * 1000).toISOString()).run();
  const attempt = await context.env.DB.prepare("SELECT failures, window_started FROM auth_attempts WHERE fingerprint = ?").bind(key).first();
  if (attempt && Number(attempt.failures) >= MAX_FAILURES && now - Date.parse(attempt.window_started) < WINDOW_MS) return json({ error: "Trop de tentatives. Réessayez dans 15 minutes." }, 429, { "retry-after": "900" });
  const admin = await context.env.DB.prepare("SELECT id, email, role, password_salt, password_hash, password_iterations FROM admin_users WHERE lower(trim(email)) = ? AND active = 1 LIMIT 1").bind(email).first();
  const record = admin || {
    password_salt: "AAAAAAAAAAAAAAAAAAAAAA",
    password_hash: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    password_iterations: 310000
  };
  const verification = await verifyPasswordDiagnostic(password, record);
  const valid = Boolean(admin) && verification.valid;
  if (!valid) {
    console.warn("FSF_AUTH_DIAG", JSON.stringify({
      event: "login_rejected",
      lookup: admin ? "hit" : "miss",
      verification: admin ? verification.reason : "dummy_check",
      ray: context.request.headers.get("cf-ray") || null
    }));
    const reset = !attempt || now - Date.parse(attempt.window_started) >= WINDOW_MS;
    await context.env.DB.prepare("INSERT INTO auth_attempts (fingerprint, failures, window_started, updated_at) VALUES (?, 1, ?, ?) ON CONFLICT(fingerprint) DO UPDATE SET failures = CASE WHEN ? THEN 1 ELSE failures + 1 END, window_started = CASE WHEN ? THEN excluded.window_started ELSE window_started END, updated_at = excluded.updated_at").bind(key, new Date(now).toISOString(), new Date(now).toISOString(), reset ? 1 : 0, reset ? 1 : 0).run();
    return json({ error: "Adresse e-mail ou mot de passe incorrect." }, 401);
  }
  await context.env.DB.prepare("DELETE FROM auth_attempts WHERE fingerprint = ?").bind(key).run();
  const session = await createSession(context, admin.id);
  return new Response(JSON.stringify({ id: admin.id, email: admin.email, role: admin.role }), { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "set-cookie": cookieHeader(session.token) } });
}
