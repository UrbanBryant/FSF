import { json, bytesFromD1 } from "../../../../lib/pages-functions/http.js";

export async function onRequestGet(context) {
  if (!context.env.DB) {
    return json({ error: "Galerie temporairement indisponible." }, 503, { "cache-control": "no-store" });
  }
  const photo = await context.env.DB.prepare(
    "SELECT image_bytes FROM photos WHERE id = ? AND status = 'published' AND consent_confirmed = 1 AND developer_only = 0 LIMIT 1"
  ).bind(context.params.id).first();
  if (!photo) return json({ error: "Image introuvable." }, 404, { "cache-control": "no-store" });

  const bytes = bytesFromD1(photo.image_bytes);
  if (!bytes || bytes.byteLength < 1 || bytes.byteLength >= 500000) {
    return json({ error: "Image indisponible." }, 404, { "cache-control": "no-store" });
  }
  return new Response(bytes, {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
      "permissions-policy": "camera=(), microphone=(), geolocation=()",
      "content-length": String(bytes.byteLength)
    }
  });
}
