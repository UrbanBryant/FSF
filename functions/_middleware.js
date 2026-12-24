const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer", "permissions-policy": "camera=(), microphone=(), geolocation=()" }
});

function decodePart(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

function decodeJson(value) {
  return JSON.parse(new TextDecoder().decode(decodePart(value)));
}

async function verifyAccessJwt(token, env) {
  const issuer = String(env.ACCESS_ISSUER || "").replace(/\/$/, "");
  const audience = String(env.ACCESS_AUD || "");
  if (!issuer || !audience) throw new Error("Access configuration missing");

  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Malformed JWT");
  const header = decodeJson(parts[0]);
  const claims = decodeJson(parts[1]);
  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported JWT");

  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== issuer || !Number.isSafeInteger(claims.exp) || claims.exp <= now) {
    throw new Error("Invalid JWT claims");
  }
  if (claims.nbf !== undefined && (!Number.isSafeInteger(claims.nbf) || claims.nbf > now + 30)) {
    throw new Error("JWT not active");
  }
  if (claims.iat !== undefined && (!Number.isSafeInteger(claims.iat) || claims.iat > now + 30 || claims.iat >= claims.exp)) {
    throw new Error("Invalid JWT issued-at claim");
  }
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(audience)) throw new Error("Invalid JWT audience");
  if (typeof claims.email !== "string" || !claims.email.includes("@")) throw new Error("Missing verified email");

  const keyResponse = await fetch(`${issuer}/cdn-cgi/access/certs`, { headers: { accept: "application/json" } });
  if (!keyResponse.ok) throw new Error("Unable to load Access signing keys");
  const keySet = await keyResponse.json();
  const jwk = (keySet.keys || []).find(key => key.kid === header.kid && key.kty === "RSA");
  if (!jwk) throw new Error("Unknown signing key");

  const publicKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    publicKey,
    decodePart(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  if (!valid) throw new Error("Invalid JWT signature");
  return { email: claims.email.trim().toLowerCase(), subject: claims.sub || null };
}

export async function onRequest(context) {
  const requestUrl = new URL(context.request.url);
  const pathname = requestUrl.pathname;
  const protectedPath = pathname === "/admin" || pathname.startsWith("/admin/") ||
    pathname === "/api/admin" || pathname.startsWith("/api/admin/");
  if (!protectedPath) return context.next();

  if (["POST", "PUT", "PATCH", "DELETE"].includes(context.request.method)) {
    if (context.request.headers.get("origin") !== requestUrl.origin) {
      return json({ error: "Origine de requête non autorisée." }, 403);
    }
  }

  if (!context.env.DB) return json({ error: "Service d'administration indisponible." }, 503);
  const token = context.request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return json({ error: "Authentification requise." }, 401);

  let identity;
  try {
    identity = await verifyAccessJwt(token, context.env);
  } catch {
    return json({ error: "Authentification invalide ou configuration Access incomplète." }, 401);
  }

  let result;
  try {
    result = await context.env.DB.prepare(
      "SELECT id, email, role FROM admin_users WHERE email = ? AND active = 1 LIMIT 1"
    ).bind(identity.email).first();
  } catch {
    return json({ error: "Base d'administration temporairement indisponible." }, 503);
  }

  if (!result) return json({ error: "Ce compte n'est pas autorisé à administrer les photos." }, 403);
  context.data.admin = { id: result.id, email: result.email, role: result.role };
  return context.next();
}
