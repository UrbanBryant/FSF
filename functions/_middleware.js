import { json } from "../lib/pages-functions/http.js";
import { findSession } from "../lib/pages-functions/auth.js";

const PUBLIC_ADMIN_PAGES = new Set(["/admin/login.html", "/admin/bootstrap.html"]);
const PUBLIC_AUTH_APIS = new Set(["/api/auth/login", "/api/auth/bootstrap"]);
const PUBLIC_ADMIN_ASSETS = new Set(["/admin/admin.css", "/admin/login.js", "/admin/bootstrap.js"]);

export async function onRequest(context) {
  const requestUrl = new URL(context.request.url);
  const pathname = requestUrl.pathname;
  if (PUBLIC_ADMIN_PAGES.has(pathname) || PUBLIC_ADMIN_ASSETS.has(pathname) || PUBLIC_AUTH_APIS.has(pathname)) return context.next();

  const protectedPage = pathname === "/admin" || pathname.startsWith("/admin/");
  const protectedApi = pathname === "/api/admin" || pathname.startsWith("/api/admin/") ||
    pathname === "/api/auth/logout";
  if (!protectedPage && !protectedApi) return context.next();

  if (["POST", "PUT", "PATCH", "DELETE"].includes(context.request.method) &&
      context.request.headers.get("origin") !== requestUrl.origin) {
    return json({ error: "Origine de requête non autorisée." }, 403);
  }

  if (!context.env.DB) {
    if (protectedPage) return new Response("Service d'administration indisponible.", { status: 503 });
    return json({ error: "Service d'administration indisponible." }, 503);
  }

  let session;
  try {
    session = await findSession(context.request, context.env.DB);
  } catch {
    return json({ error: "Service d'authentification temporairement indisponible." }, 503);
  }

  if (!session) {
    if (protectedPage) {
      const next = pathname + requestUrl.search;
      return new Response(null, {
        status: 302,
        headers: {
          location: "/admin/login.html?next=" + encodeURIComponent(next),
          "cache-control": "no-store",
          "referrer-policy": "no-referrer"
        }
      });
    }
    return json({ error: "Session expirée ou authentification requise." }, 401);
  }

  context.data.admin = { id: session.id, email: session.email, role: session.role };
  context.data.sessionId = session.sessionId;
  context.data.sessionTokenHash = session.tokenHash;
  return context.next();
}
