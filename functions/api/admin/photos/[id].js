import { json, newId, readAdmin, isPrimary, bytesFromD1 } from "../../../../lib/pages-functions/http.js";
import { readJsonBody } from "../../../../lib/pages-functions/auth.js";

export async function onRequestGet(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  const photo = await context.env.DB.prepare(
    "SELECT image_bytes, developer_only FROM photos WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();
  if (!photo || (photo.developer_only === 1 && !isPrimary(admin))) {
    return json({ error: "Photo introuvable." }, 404);
  }
  const bytes = bytesFromD1(photo.image_bytes);
  if (!bytes || bytes.byteLength < 1 || bytes.byteLength >= 500000) {
    return json({ error: "Fichier photo indisponible ou invalide." }, 404);
  }
  return new Response(bytes, {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
      "permissions-policy": "camera=(), microphone=(), geolocation=()",
      "content-length": String(bytes.byteLength)
    }
  });
}

export async function onRequestPatch(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  let body;
  try { body = await readJsonBody(context.request, 4096); }
  catch (error) {
    return json(
      { error: error.code === "REQUEST_TOO_LARGE" ? "Requête trop volumineuse." : "Requête invalide." },
      error.code === "REQUEST_TOO_LARGE" ? 413 : 400
    );
  }

  const current = await context.env.DB.prepare(
    "SELECT status, consent_confirmed, developer_only FROM photos WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();
  if (!current || (current.developer_only === 1 && !isPrimary(admin))) {
    return json({ error: "Photo introuvable." }, 404);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Requête invalide." }, 400);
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
  const photo = await context.env.DB.prepare(
    "SELECT id, developer_only FROM photos WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();
  if (!photo || (photo.developer_only === 1 && !isPrimary(admin))) {
    return json({ error: "Photo introuvable." }, 404);
  }

  const now = new Date().toISOString();
  if (isPrimary(admin)) {
    try {
      await context.env.DB.batch([
        context.env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(context.params.id),
        context.env.DB.prepare(
          "INSERT INTO audit_events (id, actor_id, action, photo_id) VALUES (?, ?, 'photo_deleted', ?)"
        ).bind(newId(), admin.id, context.params.id)
      ]);
    } catch {
      return json({ error: "Suppression définitive impossible. La photo est conservée." }, 500);
    }
    return json({ success: true, permanently_deleted: true });
  }

  try {
    await context.env.DB.batch([
      context.env.DB.prepare(
        "UPDATE photos SET status = 'draft', published_at = NULL, consent_confirmed = 0, developer_only = 1, updated_by = ?, updated_at = ? WHERE id = ?"
      ).bind(admin.id, now, context.params.id),
      context.env.DB.prepare(
        "INSERT INTO audit_events (id, actor_id, action, photo_id) VALUES (?, ?, 'photo_removed_to_developer', ?)"
      ).bind(newId(), admin.id, context.params.id)
    ]);
  } catch {
    return json({ error: "Retrait impossible. La photo reste dans son état actuel." }, 500);
  }
  return json({ success: true, preserved_for_developer: true });
}
