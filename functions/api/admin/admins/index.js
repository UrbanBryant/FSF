import { json, canManageAdmins, newId, readJsonBody } from "../../../../lib/pages-functions/http.js";
import { createPasswordRecord, validEmail, validPassword } from "../../../../lib/pages-functions/auth.js";

export async function onRequestGet(context) {
  const actor = context.data?.admin;
  if (!canManageAdmins(actor)) return json({ error: "Accès réservé aux développeurs et administrateurs." }, 403);
  const result = await context.env.DB.prepare(
    "SELECT id, email, role, active, created_at, CASE WHEN email LIKE 'deleted+%@invalid.invalid' THEN 1 ELSE 0 END AS deleted FROM admin_users ORDER BY role, created_at"
  ).all();
  return json({ admins: result.results || [] });
}

export async function onRequestPost(context) {
  const actor = context.data?.admin;
  if (!canManageAdmins(actor)) return json({ error: "Accès réservé aux développeurs et administrateurs." }, 403);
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
  const password = body.password;
  if (!validEmail(email)) return json({ error: "Adresse e-mail invalide." }, 400);
  if (!validPassword(password)) return json({ error: "Le mot de passe initial doit contenir au moins 12 caractères." }, 400);
  const record = await createPasswordRecord(password);
  const id = newId();
  try {
    await context.env.DB.batch([
      context.env.DB.prepare(
        "INSERT INTO admin_users (id, email, role, active, password_salt, password_hash, password_iterations) VALUES (?, ?, 'admin', 1, ?, ?, ?)"
      ).bind(id, email, record.salt, record.hash, record.iterations),
      context.env.DB.prepare(
        "INSERT INTO audit_events (id, actor_id, action, target_admin_id) VALUES (?, ?, 'admin_created', ?)"
      ).bind(newId(), actor.id, id)
    ]);
  } catch {
    return json({ error: "Création impossible : cette adresse e-mail est peut-être déjà utilisée." }, 409);
  }
  return json({ id, email, role: "admin", active: 1 }, 201);
}
