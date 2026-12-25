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


/**
 * Cloudflare D1 returns BLOB values to Workers as arrays of byte numbers.
 * Convert them to a binary view before constructing an HTTP Response.
 */
export function bytesFromD1Blob(value) {
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (Array.isArray(value) &&
      value.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) {
    return Uint8Array.from(value);
  }
  return null;
}
