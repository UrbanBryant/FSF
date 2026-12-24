import { json, newId } from "../../../lib/pages-functions/http.js";
import { createPasswordRecord, validEmail, validPassword } from "../../../lib/pages-functions/auth.js";

export async function onRequestPost(context) {
  if (!context.env.DB) return json({ error: "Base d'administration indisponible." }, 503);
  let body;
  try { body = await context.request.json(); } catch { return json({ error: "Formulaire invalide." }, 400); }
  const email = String(body.email || "").trim().toLowerCase();
  const password = body.password;
  if (!validEmail(email)) return json({ error: "Adresse e-mail invalide." }, 400);
  if (!validPassword(password)) return json({ error: "Le mot de passe doit contenir au moins 12 caractères." }, 400);
  const existing = await context.env.DB.prepare("SELECT id FROM admin_users WHERE role = 'principal' LIMIT 1").first();
  if (existing) return json({ error: "Le compte principal existe déjà. L'initialisation est fermée." }, 409);
  const record = await createPasswordRecord(password);
  const id = newId();
  try {
    await context.env.DB.prepare(
      "INSERT INTO admin_users (id, email, role, active, password_salt, password_hash, password_iterations) SELECT ?, ?, 'principal', 1, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM admin_users WHERE role = 'principal')"
    ).bind(id, email, record.salt, record.hash, record.iterations).run();
  } catch {
    return json({ error: "Initialisation impossible. Vérifiez que le compte principal n'existe pas déjà." }, 409);
  }
  const created = await context.env.DB.prepare("SELECT id FROM admin_users WHERE id = ?").bind(id).first();
  if (!created) return json({ error: "L'initialisation a déjà été effectuée par une autre session." }, 409);
  return json({ success: true, message: "Compte principal créé. Vous pouvez maintenant vous connecter." }, 201);
}
