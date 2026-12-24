import { json, isPrimary, newId, readAdmin } from "../../../../lib/pages-functions/http.js";

export async function onRequestGet(context) {
  const admin = readAdmin(context);
  if (!isPrimary(admin)) return json({ error: "Seul l'administrateur principal peut gérer les comptes." }, 403);
  const result = await context.env.DB.prepare(
    "SELECT id, email, role, active, created_at FROM admin_users ORDER BY role, created_at"
  ).all();
  return json({ admins: result.results || [] });
}

export async function onRequestPost(context) {
  const admin = readAdmin(context);
  if (!isPrimary(admin)) return json({ error: "Seul l'administrateur principal peut créer un compte." }, 403);
  let body;
  try { body = await context.request.json(); } catch { return json({ error: "Requête invalide." }, 400); }
  const email = String(body.email || "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "Adresse e-mail invalide." }, 400);
  }
  const id = newId();
  try {
    await context.env.DB.batch([
      context.env.DB.prepare(
        "INSERT INTO admin_users (id, email, role, active) VALUES (?, ?, 'technical_admin', 1)"
      ).bind(id, email),
      context.env.DB.prepare(
        "INSERT INTO audit_events (id, actor_id, action, target_admin_id) VALUES (?, ?, 'admin_created', ?)"
      ).bind(newId(), admin.id, id)
    ]);
  } catch {
    return json({ error: "Création impossible : cette adresse existe peut-être déjà ou la limite de trois comptes techniques est atteinte." }, 409);
  }
  return json({ id, email, role: "technical_admin", active: 1 }, 201);
}
