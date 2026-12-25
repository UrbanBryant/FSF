import { json } from "../../../lib/pages-functions/http.js";
import { clearSessionCookie } from "../../../lib/pages-functions/auth.js";

export async function onRequestPost(context) {
  if (context.data?.sessionId && context.env.DB) {
    await context.env.DB.prepare(
      "UPDATE auth_sessions SET revoked_at = ? WHERE id = ?"
    ).bind(new Date().toISOString(), context.data.sessionId).run();
  }
  return json({ success: true }, 200, { "set-cookie": clearSessionCookie() });
}
