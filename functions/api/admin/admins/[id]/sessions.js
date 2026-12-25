import { json, newId, isDeveloper } from "../../../../../lib/pages-functions/http.js";

export async function onRequestGet(context) {
  const actor = context.data?.admin;
  if (!isDeveloper(actor)) return json({ error: "Seul le développeur peut consulter les sessions des comptes." }, 403);
  const target = await context.env.DB.prepare("SELECT id, role FROM admin_users WHERE id = ? LIMIT 1").bind(context.params.id).first();
  if (!target) return json({ error: "Compte introuvable." }, 404);
  const result = await context.env.DB.prepare(
    "SELECT id, created_at, expires_at FROM admin_sessions WHERE admin_id = ? AND expires_at > ? ORDER BY created_at DESC"
  ).bind(target.id, new Date().toISOString()).all();
  return json({ sessions: result.results || [] });
}

export async function onRequestDelete(context) {
  const actor = context.data?.admin;
  if (!isDeveloper(actor)) return json({ error: "Seul le développeur peut révoquer les sessions d'un compte." }, 403);
  if (context.params.id === actor.id) return json({ error: "Utilisez Déconnexion pour révoquer votre session actuelle." }, 409);
  const target = await context.env.DB.prepare("SELECT id, role FROM admin_users WHERE id = ? LIMIT 1").bind(context.params.id).first();
  if (!target) return json({ error: "Compte introuvable." }, 404);
  if (target.role !== "admin") return json({ error: "Cette action concerne uniquement les comptes administrateurs." }, 403);

  // D1 batch executes both statements as one atomic transaction: a failed audit
  // insert rolls back the session deletion instead of leaving an unlogged change.
  const results = await context.env.DB.batch([
    context.env.DB.prepare("DELETE FROM admin_sessions WHERE admin_id = ?").bind(target.id),
    context.env.DB.prepare(
      "INSERT INTO audit_events (id, actor_id, action, target_admin_id) VALUES (?, ?, 'admin_sessions_revoked', ?)"
    ).bind(newId(), actor.id, target.id)
  ]);
  return json({ success: true, revoked_count: results[0]?.meta?.changes || 0 });
}
