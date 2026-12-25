import { json, newId, isDeveloper } from "../../../../lib/pages-functions/http.js";

export async function onRequestDelete(context) {
  const actor = context.data?.admin;
  if (!isDeveloper(actor)) return json({ error: "Seul le développeur peut désactiver un compte administrateur." }, 403);
  if (context.params.id === actor.id) return json({ error: "Le développeur ne peut pas désactiver son propre compte." }, 409);
  const target = await context.env.DB.prepare(
    "SELECT id, role, active FROM admin_users WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();
  if (!target) return json({ error: "Compte introuvable." }, 404);
  if (target.role !== "admin") return json({ error: "Un compte développeur ne peut pas être désactivé depuis cette interface." }, 403);
  if (!target.active) return json({ success: true, already_inactive: true });

  await context.env.DB.batch([
    context.env.DB.prepare("UPDATE admin_users SET active = 0, updated_at = ? WHERE id = ?").bind(new Date().toISOString(), target.id),
    context.env.DB.prepare("DELETE FROM admin_sessions WHERE admin_id = ?").bind(target.id),
    context.env.DB.prepare("INSERT INTO audit_events (id, actor_id, action, target_admin_id) VALUES (?, ?, 'admin_disabled', ?)").bind(newId(), actor.id, target.id)
  ]);
  return json({ success: true });
}
