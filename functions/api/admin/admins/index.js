import { json, isPrimary, newId } from "../../../../lib/pages-functions/http.js";
import { createPasswordRecord, validEmail, validPassword } from "../../../../lib/pages-functions/auth.js";

export async function onRequestGet(context) {
  const admin = context.data?.admin;
  if (!isPrimary(admin)) return json({ error: "Seul le principal peut gérer les comptes." }, 403);
  const result = await context.env.DB.prepare(
    "SELECT id, email, role, active, created_at FROM admin_users ORDER BY role, created_at"
  ).all();
  return json({ admins: result.results || [] });
}

export async function onRequestPost(context) {
  const admin = context.data?.admin;
  if (!isPrimary(admin)) return json({ error: "Seul le principal peut créer un compte." }, 403);
  let body;
  try { body = await context.request.json(); } catch { return json({ error: "Requête invalide." }, 400); }
  const email = String(body.email || "").trim().toLowerCase();
  const role = String(body.role || "");
  const password = body.password;
  if (!validEmail(email)) return json({ error: "Adresse e-mail invalide." }, 400);
  if (!["technique", "editeur"].includes(role)) return json({ error: "Rôle non autorisé." }, 400);
  if (!validPassword(password)) return json({ error: "Le mot de passe initial doit contenir au moins 12 caractères." }, 400);
  const record = await createPasswordRecord(password);
  const id = newId();
  try {
    await context.env.DB.batch([
      context.env.DB.prepare(
        "INSERT INTO admin_users (id, email, role, active, password_salt, password_hash, password_iterations) VALUES (?, ?, ?, 1, ?, ?, ?)"
      ).bind(id, email, role, record.salt, record.hash, record.iterations),
      context.env.DB.prepare(
        "INSERT INTO audit_events (id, actor_id, action, target_admin_id) VALUES (?, ?, 'admin_created', ?)"
      ).bind(newId(), admin.id, id)
    ]);
  } catch {
    return json({ error: "Création impossible : adresse déjà utilisée ou limite des comptes techniques atteinte." }, 409);
  }
  return json({ id, email, role, active: 1 }, 201);
}
