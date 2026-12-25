import { json, newId } from "../../../lib/pages-functions/http.js";
import {
  constantTimeEqual,
  createSession,
  generateSecret,
  isSameOrigin,
  readJsonBody,
  sha256Hex,
  sessionCookie
} from "../../../lib/pages-functions/auth.js";

export async function onRequestPost(context) {
  const request = context.request;
  if (!isSameOrigin(request)) return json({ error: "Origine de requête non autorisée." }, 403);

  const db = context.env.DB;
  const bootstrapToken = String(context.env.FSF_BOOTSTRAP_TOKEN || "");
  if (!db || bootstrapToken.length < 32) {
    return json({ error: "Initialisation désactivée : configurez le secret FSF_BOOTSTRAP_TOKEN dans Cloudflare Pages." }, 503);
  }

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
  const suppliedToken = String(body.bootstrap_token || "");
  if (!constantTimeEqual(suppliedToken, bootstrapToken)) {
    return json({ error: "Jeton d'initialisation incorrect." }, 403);
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "Adresse e-mail invalide." }, 400);
  }

  const key = generateSecret();
  const keyHash = await sha256Hex(key);
  const primary = await db.prepare(
    "SELECT id, email, access_key_hash FROM admin_users WHERE role = 'primary_admin' LIMIT 1"
  ).first();

  let adminId;
  if (primary) {
    if (primary.email.toLowerCase() !== email || primary.access_key_hash) {
      return json({ error: "Le compte développeur est déjà initialisé ou l'adresse ne correspond pas." }, 409);
    }
    adminId = primary.id;
    await db.prepare(
      "UPDATE admin_users SET access_key_hash = ?, access_key_rotated_at = ?, active = 1 WHERE id = ?"
    ).bind(keyHash, new Date().toISOString(), adminId).run();
  } else {
    const count = await db.prepare("SELECT COUNT(*) AS count FROM admin_users").first();
    if (Number(count?.count || 0) !== 0) {
      return json({ error: "Initialisation impossible : un compte existe déjà mais aucun compte développeur n'est disponible." }, 409);
    }
    adminId = newId();
    const now = new Date().toISOString();
    await db.prepare(
      "INSERT INTO admin_users (id, email, role, active, access_key_hash, access_key_rotated_at, created_at, updated_at) " +
      "VALUES (?, ?, 'primary_admin', 1, ?, ?, ?, ?)"
    ).bind(adminId, email, keyHash, now, now, now, now).run();
  }

  const session = await createSession(db, adminId);
  return json({
    success: true,
    role: "primary_admin",
    access_key: key,
    warning: "Ce code est affiché une seule fois. Copiez-le maintenant et retirez FSF_BOOTSTRAP_TOKEN des secrets Pages."
  }, 201, { "set-cookie": sessionCookie(session.token) });
}
