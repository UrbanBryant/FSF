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


/**
 * Read JSON request bodies with a hard streaming limit. Content-Length alone
 * is not sufficient because clients may omit it or send a chunked request.
 */
export async function readJsonBody(request, maxBytes = 4096) {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    const error = new Error("Request body too large");
    error.code = "REQUEST_TOO_LARGE";
    throw error;
  }

  const reader = request.body?.getReader();
  if (!reader) {
    const error = new Error("Missing request body");
    error.code = "INVALID_REQUEST_BODY";
    throw error;
  }

  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      const error = new Error("Request body too large");
      error.code = "REQUEST_TOO_LARGE";
      throw error;
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    const error = new Error("Invalid JSON body");
    error.code = "INVALID_JSON";
    throw error;
  }
}
