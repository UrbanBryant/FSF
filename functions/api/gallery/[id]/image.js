import { json } from "../../../../lib/pages-functions/http.js";

export async function onRequestGet(context) {
  if (!context.env.DB || !context.env.PHOTOS) {
    return json({ error: "Galerie temporairement indisponible." }, 503, { "cache-control": "no-store" });
  }
  const photo = await context.env.DB.prepare(
    "SELECT object_key FROM photos WHERE id = ? AND status = 'published' AND consent_confirmed = 1 LIMIT 1"
  ).bind(context.params.id).first();
  if (!photo) return json({ error: "Image introuvable." }, 404, { "cache-control": "no-store" });

  const object = await context.env.PHOTOS.get(photo.object_key);
  if (!object) return json({ error: "Image indisponible." }, 404, { "cache-control": "no-store" });
  return new Response(object.body, {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
      "permissions-policy": "camera=(), microphone=(), geolocation=()",
      "content-length": String(object.size),
      etag: object.httpEtag
    }
  });
}
