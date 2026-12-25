import { json, newId, isDeveloper } from "../../../../../lib/pages-functions/http.js";

export async function onRequestDelete(context) {
  const developer = context.data?.admin;
  if (!isDeveloper(developer)) return json({ error: "Seul le développeur peut supprimer définitivement une photo." }, 403);
  const photo = await context.env.DB.prepare("SELECT id FROM photos WHERE id = ? LIMIT 1").bind(context.params.id).first();
  if (!photo) return json({ error: "Photo introuvable." }, 404);
  try {
    await context.env.DB.batch([
      context.env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(context.params.id),
      context.env.DB.prepare("INSERT INTO audit_events (id, actor_id, action, photo_id) VALUES (?, ?, 'photo_deleted', ?)").bind(newId(), developer.id, context.params.id)
    ]);
  } catch {
    return json({ error: "Suppression définitive impossible. La photo est conservée." }, 500);
  }
  return json({ success: true, permanently_deleted: true });
}
