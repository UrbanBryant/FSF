import { json } from "../lib/pages-functions/http.js";
import { readSession } from "../lib/pages-functions/auth.js";

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const path = url.pathname;
  const isAuthMutation = path.startsWith("/api/auth/") && ["POST", "PUT", "PATCH", "DELETE"].includes(context.request.method);
  const isAdminApi = path === "/api/admin" || path.startsWith("/api/admin/");
  const mutating = ["POST", "PUT", "PATCH", "DELETE"].includes(context.request.method);

  if (isAuthMutation || (isAdminApi && mutating)) {
    const origin = context.request.headers.get("origin");
    if (!origin || origin !== url.origin) return json({ error: "Origine de requête non autorisée." }, 403);
    if (context.request.headers.get("sec-fetch-site") === "cross-site") return json({ error: "Requête intersite refusée." }, 403);
  }

  if (!isAdminApi) return context.next();
  if (!context.env.DB) return json({ error: "Service d'administration indisponible." }, 503);

  let admin;
  try { admin = await readSession(context); }
  catch { return json({ error: "Session indisponible. Réessayez." }, 503); }
  if (!admin) return json({ error: "Session expirée ou connexion requise." }, 401);

  context.data.admin = { id: admin.id, email: admin.email, role: admin.role };
  return context.next();
}
