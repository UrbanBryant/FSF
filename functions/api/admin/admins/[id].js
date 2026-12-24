import { json, newId, readAdmin, isPrimary } from "../../../../lib/pages-functions/http.js";

export async function onRequestDelete(context) {
  const admin = readAdmin(context);
  if (!isPrimary(admin)) return json({ error: "Seul l'administrateur principal peut désactiver un compte." }, 403);
  if (context.params.id === admin.id) return json({ error: "Le compte principal ne peut pas être désactivé ici." }, 409);
  const target = await context.env.DB.prepare(
    "SELECT id, role, active FROM admin_users WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();
  if (!target) return json({ error: "Compte introuvable." }, 404);
  if (target.role !== "technical_admin") return json({ error: "Cette opération est réservée aux comptes techniques." }, 403);
  if (target.active === 0) return json({ success: true, already_inactive: true });

  await context.env.DB.batch([
    context.env.DB.prepare(
      "UPDATE admin_users SET active = 0, updated_at = ? WHERE id = ?"
    ).bind(new Date().toISOString(), target.id),
    context.env.DB.prepare(
      "INSERT INTO audit_events (id, actor_id, action, target_admin_id) VALUES (?, ?, 'admin_disabled', ?)"
    ).bind(newId(), admin.id, target.id)
  ]);
  return json({ success: true });
}
