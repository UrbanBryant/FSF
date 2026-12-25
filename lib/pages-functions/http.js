export function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
      "permissions-policy": "camera=(), microphone=(), geolocation=()",
      ...extraHeaders
    }
  });
}

export function readAdmin(context) {
  return context.data?.admin || null;
}

export function isDeveloper(admin) {
  return admin?.role === "developer";
}

export function isAdmin(admin) {
  return admin?.role === "admin";
}

export function canManageAdmins(admin) {
  return isDeveloper(admin) || isAdmin(admin);
}

export function newId() {
  return crypto.randomUUID();
}
