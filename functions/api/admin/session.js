import { json, readAdmin } from "../../../lib/pages-functions/http.js";

export async function onRequestGet(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Session administrateur indisponible." }, 401);
  return json({ id: admin.id, email: admin.email, role: admin.role });
}
