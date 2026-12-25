import { json, newId, readAdmin, isPrimary } from "../../../../../lib/pages-functions/http.js";

export async function onRequestPost(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  const photo = await context.env.DB.prepare(
    "SELECT status, developer_only FROM photos WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();
  if (!photo || (photo.developer_only === 1 && !isPrimary(admin))) {
    return json({ error: "Photo introuvable." }, 404);
  }
  if (photo.status !== "published") return json({ error: "Cette photo n'est pas publiée." }, 409);

  const now = new Date().toISOString();
  const developerOnly = isPrimary(admin) ? 0 : 1;
  try {
    await context.env.DB.batch([
      context.env.DB.prepare(
        "UPDATE photos SET status = 'draft', published_at = NULL, consent_confirmed = 0, developer_only = ?, updated_by = ?, updated_at = ? WHERE id = ? AND status = 'published'"
      ).bind(developerOnly, admin.id, now, context.params.id),
      context.env.DB.prepare(
        "INSERT INTO audit_events (id, actor_id, action, photo_id) VALUES (?, ?, 'photo_unpublished', ?)"
      ).bind(newId(), admin.id, context.params.id)
    ]);
  } catch {
    return json({ error: "Retrait de la galerie impossible." }, 400);
  }
  return json({
    success: true,
    status: "draft",
    developer_only: developerOnly,
    consent_confirmed: 0
  });
}
