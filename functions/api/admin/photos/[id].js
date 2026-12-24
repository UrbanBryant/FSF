import { json, newId, readAdmin } from "../../../../lib/pages-functions/http.js";

export async function onRequestGet(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  const photo = await context.env.DB.prepare(
    "SELECT object_key FROM photos WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();
  if (!photo) return json({ error: "Photo introuvable." }, 404);
  const object = await context.env.PHOTOS.get(photo.object_key);
  if (!object) return json({ error: "Fichier photo introuvable dans le stockage." }, 404);
  return new Response(object.body, {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
      "permissions-policy": "camera=(), microphone=(), geolocation=()",
      "content-length": String(object.size)
    }
  });
}

export async function onRequestPatch(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  let body;
  try { body = await context.request.json(); } catch { return json({ error: "Requête invalide." }, 400); }

  const current = await context.env.DB.prepare(
    "SELECT status, consent_confirmed FROM photos WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();
  if (!current) return json({ error: "Photo introuvable." }, 404);

  const caption = String(body.caption ?? "").trim().slice(0, 500);
  const altText = String(body.alt_text ?? "").trim().slice(0, 300);
  const consent = body.consent_confirmed === true ? 1 : 0;
  if (current.status === "published" && consent !== 1) {
    return json({ error: "Dépubliez la photo avant de retirer la confirmation de consentement." }, 409);
  }

  try {
    await context.env.DB.batch([
      context.env.DB.prepare(
        "UPDATE photos SET caption = ?, alt_text = ?, consent_confirmed = ?, updated_by = ?, updated_at = ? WHERE id = ?"
      ).bind(caption, altText, consent, admin.id, new Date().toISOString(), context.params.id),
      context.env.DB.prepare(
        "INSERT INTO audit_events (id, actor_id, action, photo_id) VALUES (?, ?, 'photo_updated', ?)"
      ).bind(newId(), admin.id, context.params.id)
    ]);
  } catch {
    return json({ error: "Modification impossible. Vérifiez les informations et réessayez." }, 400);
  }
  return json({ success: true });
}

export async function onRequestDelete(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  if (!context.env.PHOTOS) return json({ error: "Stockage photo non configuré." }, 503);
  const photo = await context.env.DB.prepare(
    "SELECT object_key FROM photos WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();
  if (!photo) return json({ error: "Photo introuvable." }, 404);

  try {
    await context.env.PHOTOS.delete(photo.object_key);
  } catch {
    try {
      await context.env.DB.prepare(
        "INSERT INTO audit_events (id, actor_id, action, photo_id) VALUES (?, ?, 'photo_delete_failed', ?)"
      ).bind(newId(), admin.id, context.params.id).run();
    } catch {}
    return json({ error: "Le fichier n'a pas été supprimé du stockage. La fiche est conservée pour permettre une nouvelle tentative." }, 502);
  }

  try {
    await context.env.DB.batch([
      context.env.DB.prepare(
        "DELETE FROM photos WHERE id = ?"
      ).bind(context.params.id),
      context.env.DB.prepare(
        "INSERT INTO audit_events (id, actor_id, action, photo_id) VALUES (?, ?, 'photo_deleted', ?)"
      ).bind(newId(), admin.id, context.params.id)
    ]);
  } catch {
    return json({ error: "Le fichier a été supprimé, mais la fiche reste à nettoyer. Réessayez la suppression." }, 500);
  }
  return json({ success: true });
}
