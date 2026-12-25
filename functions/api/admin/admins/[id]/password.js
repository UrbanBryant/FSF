import { json, newId, isDeveloper, readJsonBody } from "../../../../../lib/pages-functions/http.js";
import { createPasswordRecord, validPassword } from "../../../../../lib/pages-functions/auth.js";

// Developer-initiated password reset. No email service or public reset token is involved.
export async function onRequestPost(context) {
  const actor = context.data?.admin;
  if (!isDeveloper(actor)) return json({ error: "Seul le développeur peut réinitialiser le mot de passe d'un compte." }, 403);
  if (context.params.id === actor.id) return json({ error: "Utilisez la fonction de changement de votre propre mot de passe." }, 409);

  let body;
  try { body = await readJsonBody(context.request, 4096); }
  catch (error) {
    return json({ error: error.code === "REQUEST_TOO_LARGE" ? "Requête trop volumineuse." : "Requête invalide." },
      error.code === "REQUEST_TOO_LARGE" ? 413 : 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || !validPassword(body.new_password)) {
    return json({ error: "Le nouveau mot de passe doit contenir entre 12 et 256 caractères." }, 400);
  }

  const target = await context.env.DB.prepare(
    "SELECT id, role, active FROM admin_users WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();
  if (!target) return json({ error: "Compte introuvable." }, 404);
  if (target.role !== "admin") return json({ error: "La réinitialisation depuis cette interface concerne uniquement les comptes administrateurs." }, 403);
  if (!target.active) return json({ error: "Ce compte est désactivé. Réactivez-le avant de réinitialiser son mot de passe." }, 409);

  const record = await createPasswordRecord(body.new_password);
  await context.env.DB.batch([
    context.env.DB.prepare(
      "UPDATE admin_users SET password_salt = ?, password_hash = ?, password_iterations = ?, updated_at = ? WHERE id = ?"
    ).bind(record.salt, record.hash, record.iterations, new Date().toISOString(), target.id),
    context.env.DB.prepare("DELETE FROM admin_sessions WHERE admin_id = ?").bind(target.id),
    context.env.DB.prepare(
      "INSERT INTO audit_events (id, actor_id, action, target_admin_id) VALUES (?, ?, 'admin_password_reset', ?)"
    ).bind(newId(), actor.id, target.id)
  ]);
  return json({ success: true, sessions_revoked: true, message: "Mot de passe réinitialisé. Toutes les sessions de ce compte ont été révoquées." });
}
