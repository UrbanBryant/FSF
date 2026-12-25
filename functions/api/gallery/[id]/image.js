import { json, bytesFromD1Blob } from "../../../../lib/pages-functions/http.js";

export async function onRequestGet(context) {
  if (!context.env.DB) {
    return json({ error: "Galerie temporairement indisponible." }, 503, { "cache-control": "no-store" });
  }
  const photo = await context.env.DB.prepare(
    "SELECT image_blob, file_size_bytes FROM photos " +
    "WHERE id = ? AND status = 'published' AND consent_confirmed = 1 " +
    "AND developer_review_required = 0 AND length(trim(alt_text)) > 0 LIMIT 1"
  ).bind(context.params.id).first();

  const bytes = bytesFromD1Blob(photo?.image_blob);
  if (!bytes || bytes.byteLength < 1 || bytes.byteLength !== Number(photo.file_size_bytes)) {
    return json({ error: "Image introuvable ou fichier D1 invalide." }, 404, { "cache-control": "no-store" });
  }

  return new Response(bytes, {
    headers: {
      "content-type": "image/jpeg",
      "content-length": String(bytes.byteLength),
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer"
    }
  });
}
