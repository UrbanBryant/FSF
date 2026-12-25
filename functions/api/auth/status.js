import { json } from "../../../lib/pages-functions/http.js";
export async function onRequestGet(context) {
  if (!context.env.DB) return json({ error: "Base d'administration indisponible." }, 503);
  const row = await context.env.DB.prepare("SELECT 1 AS ready FROM admin_users WHERE role = 'developer' LIMIT 1").first();
  return json({ setup_required: !row });
}
