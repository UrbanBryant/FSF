import { json } from "../../../lib/pages-functions/http.js";

export async function onRequestGet(context) {
  if (!context.env.DB) return json({ photos: [] }, 200, { "cache-control": "public, max-age=60" });
  const result = await context.env.DB.prepare(
    "SELECT id, caption, alt_text, width_px, height_px, published_at FROM photos WHERE status = 'published' AND consent_confirmed = 1 AND developer_review_required = 0 AND length(trim(alt_text)) > 0 ORDER BY published_at DESC LIMIT 100"
  ).all();
  return json({ photos: result.results || [] }, 200, {
    "cache-control": "no-store"
  });
}
