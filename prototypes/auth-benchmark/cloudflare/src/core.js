import { Argon2Type, Argon2Version } from "@phi-ag/argon2";

const TEST_PASSWORD = "FSF-benchmark-only-not-a-real-password";
const PBKDF2_SALT_B64URL = "AAECAwQFBgcICQoLDA0ODw";
const PBKDF2_EXPECTED_B64URL = "9pz7jF2SKeMj4X1Y30dNJLETvFpw6xMKlXu8FnOd3pk";

const ARGON_PROFILES = Object.freeze(Object.assign(Object.create(null), {
  "owasp-46m": Object.freeze({ memoryCost: 47_104, timeCost: 1, parallelism: 1 }),
  "owasp-19m": Object.freeze({ memoryCost: 19_456, timeCost: 2, parallelism: 1 })
}));

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, max-age=0",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "x-frame-options": "DENY"
    }
  });
}

function decodeBase64Url(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function safeEqual(left, right) {
  if (!(left instanceof Uint8Array) || !(right instanceof Uint8Array) || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

function safeTokenEqual(candidate, expected) {
  if (typeof candidate !== "string" || typeof expected !== "string") return false;
  return safeEqual(new TextEncoder().encode(candidate), new TextEncoder().encode(expected));
}

async function requestHasBody(request) {
  if (request.body === null) return false;

  const reader = request.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return false;
      if (value && value.byteLength > 0) {
        await reader.cancel();
        return true;
      }
    }
  } catch {
    // A body stream that cannot be inspected is rejected (fail closed).
    return true;
  } finally {
    reader.releaseLock();
  }
}

function authorized(request, env) {
  const expected = env.AUTH_BENCH_TOKEN;
  if (typeof expected !== "string" || expected.length < 32) return false;
  const authorization = request.headers.get("authorization") || "";
  if (!authorization.startsWith("Bearer ")) return false;
  return safeTokenEqual(authorization.slice(7), expected);
}

function parseArgon2EncodedParameters(encoded) {
  const match = /^\$argon2id\$v=(\d+)\$m=(\d+),t=(\d+),p=(\d+)\$[A-Za-z0-9+/]+={0,2}\$[A-Za-z0-9+/]+={0,2}$/.exec(encoded);
  if (!match) throw new Error("Unexpected Argon2id PHC encoding");
  return {
    version: Number(match[1]),
    memoryCost: Number(match[2]),
    timeCost: Number(match[3]),
    parallelism: Number(match[4])
  };
}

function runArgon2(argon2, profileName) {
  if (!Object.hasOwn(ARGON_PROFILES, profileName)) {
    throw new Error("Unsupported benchmark profile");
  }
  const profile = ARGON_PROFILES[profileName];

  const start = performance.now();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hashStart = performance.now();
  const { encoded } = argon2.hash(TEST_PASSWORD, {
    salt,
    hashLength: 32,
    timeCost: profile.timeCost,
    memoryCost: profile.memoryCost,
    parallelism: profile.parallelism,
    type: Argon2Type.Argon2id,
    version: Argon2Version.Version13
  });
  const hashMs = performance.now() - hashStart;

  // Verify the actual PHC string, not merely the response metadata.
  const encodedParameters = parseArgon2EncodedParameters(encoded);
  if (
    encodedParameters.version !== 19 ||
    encodedParameters.memoryCost !== profile.memoryCost ||
    encodedParameters.timeCost !== profile.timeCost ||
    encodedParameters.parallelism !== profile.parallelism
  ) {
    throw new Error("Encoded Argon2id parameters do not match the selected profile");
  }

  const verifyStart = performance.now();
  const verification = argon2.tryVerify(encoded, TEST_PASSWORD);
  const verifyMs = performance.now() - verifyStart;

  return {
    profile: profileName,
    algorithm: "Argon2id",
    argon2_version: "1.3",
    memory_kib: encodedParameters.memoryCost,
    iterations: encodedParameters.timeCost,
    parallelism: encodedParameters.parallelism,
    encoded_parameters_verified: true,
    hash_ms: Number(hashMs.toFixed(3)),
    verify_ms: Number(verifyMs.toFixed(3)),
    total_ms: Number((performance.now() - start).toFixed(3)),
    verified: verification.success === true
  };
}

async function runPbkdf2Baseline() {
  const salt = decodeBase64Url(PBKDF2_SALT_B64URL);
  const expected = decodeBase64Url(PBKDF2_EXPECTED_B64URL);
  const start = performance.now();
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(TEST_PASSWORD),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derived = new Uint8Array(await crypto.subtle.deriveBits({
    name: "PBKDF2",
    hash: "SHA-256",
    salt,
    iterations: 100_000
  }, key, 256));
  return {
    algorithm: "PBKDF2-HMAC-SHA256",
    iterations: 100_000,
    elapsed_ms: Number((performance.now() - start).toFixed(3)),
    verified: safeEqual(derived, expected)
  };
}

async function runPbkdf2ProductionCompatibilityProbe() {
  const iterations = 310_000;
  const salt = decodeBase64Url(PBKDF2_SALT_B64URL);
  const expected = decodeBase64Url("fXpZqxC3dast94lAJPnM-kNoIHdDtB6h3TTDmRMRtR0");
  const start = performance.now();
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(TEST_PASSWORD),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const derived = new Uint8Array(await crypto.subtle.deriveBits({
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations
    }, key, 256));
    return {
      algorithm: "PBKDF2-HMAC-SHA256",
      iterations,
      supported: true,
      elapsed_ms: Number((performance.now() - start).toFixed(3)),
      verified: safeEqual(derived, expected),
      error_name: null
    };
  } catch (error) {
    return {
      algorithm: "PBKDF2-HMAC-SHA256",
      iterations,
      supported: false,
      elapsed_ms: Number((performance.now() - start).toFixed(3)),
      verified: false,
      error_name: error instanceof Error ? error.name : "UnknownError"
    };
  }
}

export function createWorker(argon2) {
  let benchmarkInFlight = false;

  return {
    async fetch(request, env) {
      const url = new URL(request.url);

      if (request.method === "GET" && url.pathname === "/healthz" && url.search === "") {
        return json({ ok: true, service: "fsf-auth-benchmark" });
      }

      if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
      if (await requestHasBody(request)) return json({ error: "request_body_not_supported" }, 415);
      if (!authorized(request, env)) return json({ error: "unauthorized" }, 401);

      const isPbkdf2 = url.pathname === "/benchmark/pbkdf2-100k" && url.search === "";
      const isPbkdf2Compatibility = url.pathname === "/benchmark/pbkdf2-310k-compat" && url.search === "";
      const profileName = url.searchParams.get("profile");
      const isArgon =
        url.pathname === "/benchmark/argon2id" &&
        url.searchParams.size === 1 &&
        [...url.searchParams.keys()].every(key => key === "profile") &&
        Object.hasOwn(ARGON_PROFILES, profileName);

      if (!isPbkdf2 && !isPbkdf2Compatibility && !isArgon) return json({ error: "benchmark_not_found" }, 404);
      if (benchmarkInFlight) return json({ error: "benchmark_already_running" }, 429);

      benchmarkInFlight = true;
      try {
        const result = isPbkdf2
          ? await runPbkdf2Baseline()
          : isPbkdf2Compatibility
            ? await runPbkdf2ProductionCompatibilityProbe()
            : runArgon2(argon2, profileName);
        if (isPbkdf2Compatibility) return json(result);
        if (!result.verified) return json({ error: "synthetic_verification_failed" }, 500);
        return json(result);
      } catch (error) {
        const errorName = error instanceof Error ? error.name : "UnknownError";
        console.warn("FSF_AUTH_BENCH_ERROR", JSON.stringify({
          event: "benchmark_failed",
          profile: isPbkdf2 ? "pbkdf2-100k" : "argon2id",
          error_name: errorName
        }));
        return json({ error: "benchmark_execution_failed" }, 500);
      } finally {
        benchmarkInFlight = false;
      }
    }
  };
}
