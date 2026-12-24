import { json } from "../../../../lib/pages-functions/http.js";
export async function onRequestGet(context) {
  if (!context.env.DB) return json({ error: "Galerie temporairement indisponible." }, 503, { "cache-control": "no-store" });
  const photo = await context.env.DB.prepare(
    "SELECT image_blob, file_size_bytes FROM photos WHERE id = ? AND status = 'published' AND consent_confirmed = 1 AND length(trim(alt_text)) > 0 LIMIT 1"
  ).bind(context.params.id).first();
  if (!photo?.image_blob) return json({ error: "Image introuvable." }, 404, { "cache-control": "no-store" });
  return new Response(photo.image_blob, { headers: { "content-type": "image/jpeg", "content-length": String(photo.file_size_bytes), "cache-control": "no-store", "x-content-type-options": "nosniff", "x-frame-options": "DENY" } });
}
