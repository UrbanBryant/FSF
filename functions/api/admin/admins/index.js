import { json, newId, readAdmin } from "../../../../lib/pages-functions/http.js";
import { generateSecret, sha256Hex, readJsonBody } from "../../../../lib/pages-functions/auth.js";

export async function onRequestGet(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  const result = await context.env.DB.prepare(
    "SELECT id, email, role, active, created_at, access_key_rotated_at FROM admin_users ORDER BY role, created_at"
  ).all();
  return json({ admins: result.results || [] });
}

export async function onRequestPost(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  let body;
  try { body = await readJsonBody(context.request, 4096); }
  catch (error) {
    return json(
      { error: error.code === "REQUEST_TOO_LARGE" ? "Requête trop volumineuse." : "Requête invalide." },
      error.code === "REQUEST_TOO_LARGE" ? 413 : 400
    );
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Requête invalide." }, 400);
  const email = String(body.email || "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "Adresse e-mail invalide." }, 400);
  }

  const id = newId();
  const accessKey = generateSecret();
  const keyHash = await sha256Hex(accessKey);
  const now = new Date().toISOString();
  try {
    await context.env.DB.batch([
      context.env.DB.prepare(
        "INSERT INTO admin_users (id, email, role, active, access_key_hash, access_key_rotated_at, created_at, updated_at) " +
        "VALUES (?, ?, 'technical_admin', 1, ?, ?, ?, ?)"
      ).bind(id, email, keyHash, now, now, now, now),
      context.env.DB.prepare(
        "INSERT INTO audit_events (id, actor_id, action, target_admin_id) VALUES (?, ?, 'admin_created', ?)"
      ).bind(newId(), admin.id, id)
    ]);
  } catch {
    return json({ error: "Création impossible : cette adresse existe peut-être déjà ou la limite de trois Administrateurs est atteinte." }, 409);
  }

  return json({
    id,
    email,
    role: "technical_admin",
    active: 1,
    access_key: accessKey,
    warning: "Le code d'accès est affiché une seule fois. Transmettez-le à l'administrateur par un canal privé."
  }, 201);
}
