import { json, newId, readAdmin } from "../../../../lib/pages-functions/http.js";

export async function onRequestGet(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  const photo = await context.env.DB.prepare("SELECT image_blob, file_size_bytes FROM photos WHERE id = ? LIMIT 1").bind(context.params.id).first();
  if (!photo?.image_blob) return json({ error: "Photo introuvable." }, 404);
  return new Response(photo.image_blob, { headers: { "content-type": "image/jpeg", "content-length": String(photo.file_size_bytes), "cache-control": "private, no-store", "x-content-type-options": "nosniff", "x-frame-options": "DENY" } });
}

export async function onRequestPatch(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  let body;
  try { body = await context.request.json(); } catch { return json({ error: "Requête invalide." }, 400); }
  const current = await context.env.DB.prepare("SELECT status FROM photos WHERE id = ? LIMIT 1").bind(context.params.id).first();
  if (!current) return json({ error: "Photo introuvable." }, 404);
  if (admin.role === "technique" && current.status !== "draft") return json({ error: "Le rôle technique ne peut modifier que les brouillons." }, 403);
  const caption = String(body.caption ?? "").trim().slice(0, 500);
  const altText = String(body.alt_text ?? "").trim().slice(0, 300);
  const consent = body.consent_confirmed === true ? 1 : 0;
  if (current.status === "published" && consent !== 1) return json({ error: "Dépubliez la photo avant de retirer la confirmation de consentement." }, 409);
  try {
    await context.env.DB.batch([
      context.env.DB.prepare("UPDATE photos SET caption = ?, alt_text = ?, consent_confirmed = ?, updated_by = ?, updated_at = ? WHERE id = ?").bind(caption, altText, consent, admin.id, new Date().toISOString(), context.params.id),
      context.env.DB.prepare("INSERT INTO audit_events (id, actor_id, action, photo_id) VALUES (?, ?, 'photo_updated', ?)").bind(newId(), admin.id, context.params.id)
    ]);
  } catch { return json({ error: "Modification impossible. Vérifiez les informations et réessayez." }, 400); }
  return json({ success: true });
}

export async function onRequestDelete(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  if (admin.role === "editeur") return json({ error: "Le rôle éditeur ne peut pas supprimer les photos." }, 403);
  const exists = await context.env.DB.prepare("SELECT status FROM photos WHERE id = ? LIMIT 1").bind(context.params.id).first();
  if (!exists) return json({ error: "Photo introuvable." }, 404);
  if (admin.role === "technique" && exists.status !== "draft") return json({ error: "Le rôle technique ne peut supprimer que les brouillons." }, 403);
  try {
    await context.env.DB.batch([
      context.env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(context.params.id),
      context.env.DB.prepare("INSERT INTO audit_events (id, actor_id, action, photo_id) VALUES (?, ?, 'photo_deleted', ?)").bind(newId(), admin.id, context.params.id)
    ]);
  } catch { return json({ error: "Suppression de la photo impossible." }, 500); }
  return json({ success: true });
}
