import { json, newId, readAdmin, bytesFromD1Blob, readJsonBody } from "../../../../lib/pages-functions/http.js";

export async function onRequestGet(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  const photo = await context.env.DB.prepare(
    "SELECT image_blob, file_size_bytes FROM photos WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();

  const bytes = bytesFromD1Blob(photo?.image_blob);
  if (!bytes || bytes.byteLength < 1 || bytes.byteLength !== Number(photo.file_size_bytes)) {
    return json({ error: "Photo introuvable ou fichier D1 invalide." }, 404);
  }

  return new Response(bytes, {
    headers: {
      "content-type": "image/jpeg",
      "content-length": String(bytes.byteLength),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer"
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
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Requête invalide." }, 400);
  const current = await context.env.DB.prepare("SELECT status FROM photos WHERE id = ? LIMIT 1").bind(context.params.id).first();
  if (!current) return json({ error: "Photo introuvable." }, 404);
  const caption = String(body.caption ?? "").trim().slice(0, 500);
  const altText = String(body.alt_text ?? "").trim().slice(0, 300);
  const consent = body.consent_confirmed === true ? 1 : 0;
  if (current.status === "published" && consent !== 1) return json({ error: "Retirez la publication avant de retirer la confirmation de consentement." }, 409);
  try {
    await context.env.DB.batch([
      context.env.DB.prepare("UPDATE photos SET caption = ?, alt_text = ?, consent_confirmed = ?, updated_by = ?, updated_at = ? WHERE id = ?").bind(caption, altText, consent, admin.id, new Date().toISOString(), context.params.id),
      context.env.DB.prepare("INSERT INTO audit_events (id, actor_id, action, photo_id) VALUES (?, ?, 'photo_updated', ?)").bind(newId(), admin.id, context.params.id)
    ]);
  } catch { return json({ error: "Modification impossible. Vérifiez les informations et réessayez." }, 400); }
  return json({ success: true });
}

// DELETE is intentionally a soft removal for both developers and administrators.
// The image blob, metadata and consent remain available in the developer review queue.
export async function onRequestDelete(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  const photo = await context.env.DB.prepare("SELECT id, status, developer_review_required FROM photos WHERE id = ? LIMIT 1").bind(context.params.id).first();
  if (!photo) return json({ error: "Photo introuvable." }, 404);
  if (photo.developer_review_required === 1) return json({ error: "Cette photo est déjà dans la file de vérification du développeur." }, 409);
  const now = new Date().toISOString();
  try {
    await context.env.DB.batch([
      context.env.DB.prepare("UPDATE photos SET status = 'draft', developer_review_required = 1, published_at = NULL, updated_by = ?, updated_at = ? WHERE id = ?")
        .bind(admin.id, now, context.params.id),
      context.env.DB.prepare("INSERT INTO audit_events (id, actor_id, action, photo_id) VALUES (?, ?, 'photo_sent_to_developer', ?)")
        .bind(newId(), admin.id, context.params.id)
    ]);
  } catch { return json({ error: "Impossible de déplacer cette photo vers la vérification développeur." }, 500); }
  return json({ success: true, status: "draft", developer_review_required: 1, message: "La photo est conservée et mise en brouillon pour le développeur." });
}
