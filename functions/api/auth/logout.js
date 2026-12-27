import { json } from "../../../lib/pages-functions/http.js";
import { clearCookieHeader, getCookie, hashToken } from "../../../lib/pages-functions/auth.js";

export async function onRequestPost(context) {
  const token = getCookie(context.request);
  if (token && context.env.DB) {
    await context.env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").bind(await hashToken(token)).run();
  }
  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "set-cookie": clearCookieHeader() }
  });
}
