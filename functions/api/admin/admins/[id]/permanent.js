import { json, newId, isDeveloper } from "../../../../../lib/pages-functions/http.js";

// This is a logical deletion: credentials and personal email are erased, sessions
// are revoked, and the immutable row remains as a tombstone for photo/audit foreign keys.
export async function onRequestDelete(context) {
  const actor = context.data?.admin;
  if (!isDeveloper(actor)) return json({ error: "Seul un développeur peut supprimer un compte administrateur." }, 403);
  if (context.params.id === actor.id) return json({ error: "Vous ne pouvez pas supprimer votre propre compte développeur." }, 409);

  const target = await context.env.DB.prepare(
    "SELECT id, role, email FROM admin_users WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();
  if (!target) return json({ error: "Compte introuvable." }, 404);
  if (target.role !== "admin") return json({ error: "Seuls les comptes administrateurs peuvent être supprimés depuis cette interface." }, 403);
  if (String(target.email).startsWith("deleted+") && String(target.email).endsWith("@invalid.invalid")) {
    return json({ success: true, already_deleted: true });
  }

  const now = new Date().toISOString();
  const anonymizedEmail = `deleted+${target.id}@invalid.invalid`;
  try {
    await context.env.DB.batch([
      context.env.DB.prepare(
        "UPDATE admin_users SET email = ?, active = 0, password_salt = '', password_hash = '', updated_at = ? WHERE id = ? AND role = 'admin'"
      ).bind(anonymizedEmail, now, target.id),
      context.env.DB.prepare("DELETE FROM admin_sessions WHERE admin_id = ?").bind(target.id),
      context.env.DB.prepare(
        "INSERT INTO audit_events (id, actor_id, action, target_admin_id) VALUES (?, ?, 'admin_deleted', ?)"
      ).bind(newId(), actor.id, target.id)
    ]);
  } catch {
    return json({ error: "Suppression impossible. Le compte et son historique ont été conservés." }, 500);
  }
  return json({ success: true, account_access_removed: true, account_record_retained: true, audit_history_preserved: true });
}
