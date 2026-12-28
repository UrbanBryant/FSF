import { createServer } from "node:http";
import { timingSafeEqual, randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";
import argon2 from "argon2";

const HOST = "0.0.0.0";
const PORT = Number(process.env.PORT || 10000);
const TEST_PASSWORD = "FSF-benchmark-only-not-a-real-password";
const PROFILES = Object.freeze({
  "owasp-46m": Object.freeze({ memoryCost: 47_104, timeCost: 1, parallelism: 1 }),
  "owasp-19m": Object.freeze({ memoryCost: 19_456, timeCost: 2, parallelism: 1 })
});

export function safeSecretEqual(candidate, expected) {
  if (typeof candidate !== "string" || typeof expected !== "string") return false;
  const left = Buffer.from(candidate, "utf8");
  const right = Buffer.from(expected, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function runArgon2Benchmark(profileName) {
  const profile = PROFILES[profileName];
  if (!profile) throw new Error("Unsupported benchmark profile");

  const salt = randomBytes(16);
  const memoryBefore = process.memoryUsage();
  const cpuBefore = process.cpuUsage();
  const start = performance.now();

  const hashStart = performance.now();
  const encodedHash = await argon2.hash(TEST_PASSWORD, {
    type: argon2.argon2id,
    memoryCost: profile.memoryCost,
    timeCost: profile.timeCost,
    parallelism: profile.parallelism,
    hashLength: 32,
    salt
  });
  const hashMs = performance.now() - hashStart;

  const verifyStart = performance.now();
  const verified = await argon2.verify(encodedHash, TEST_PASSWORD, {
    type: argon2.argon2id
  });
  const verifyMs = performance.now() - verifyStart;

  const totalMs = performance.now() - start;
  const cpu = process.cpuUsage(cpuBefore);
  const memoryAfter = process.memoryUsage();

  // Never return the encoded hash, salt, or synthetic password.
  return {
    profile: profileName,
    algorithm: "Argon2id",
    memory_kib: profile.memoryCost,
    iterations: profile.timeCost,
    parallelism: profile.parallelism,
    hash_ms: Number(hashMs.toFixed(3)),
    verify_ms: Number(verifyMs.toFixed(3)),
    total_ms: Number(totalMs.toFixed(3)),
    cpu_user_ms: Number((cpu.user / 1000).toFixed(3)),
    cpu_system_ms: Number((cpu.system / 1000).toFixed(3)),
    rss_before_bytes: memoryBefore.rss,
    rss_after_bytes: memoryAfter.rss,
    rss_delta_bytes: memoryAfter.rss - memoryBefore.rss,
    verified: verified === true
  };
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store, max-age=0",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY"
  });
  response.end(body);
}

export function createBenchmarkServer({ token = process.env.AUTH_BENCH_TOKEN } = {}) {
  let running = false;
  let lastStartedAt = 0;

  return createServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://localhost");

    if (request.method === "GET" && url.pathname === "/healthz") {
      return sendJson(response, 200, { ok: true, service: "fsf-auth-benchmark-render" });
    }

    if (request.method !== "POST" || !url.pathname.startsWith("/benchmark/")) {
      return sendJson(response, 404, { error: "not_found" });
    }

    if (typeof token !== "string" || token.length < 32) {
      return sendJson(response, 503, { error: "benchmark_token_not_configured" });
    }

    const authorization = request.headers.authorization || "";
    const suppliedToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!safeSecretEqual(suppliedToken, token)) {
      return sendJson(response, 401, { error: "unauthorized" });
    }

    // These endpoints accept no request body: the benchmark uses a fixed,
    // synthetic password embedded in this test-only source.
    if ((request.headers["content-length"] && request.headers["content-length"] !== "0") ||
        request.headers["transfer-encoding"]) {
      return sendJson(response, 415, { error: "request_body_not_supported" });
    }

    const profileName = url.pathname === "/benchmark/argon2id" ? url.searchParams.get("profile") : null;
    const isAllowedArgonPath = url.pathname === "/benchmark/argon2id" &&
      [...url.searchParams.keys()].every(key => key === "profile") &&
      Boolean(PROFILES[profileName]);
    if (!isAllowedArgonPath || url.pathname !== "/benchmark/argon2id") {
      return sendJson(response, 404, { error: "benchmark_not_found" });
    }

    if (running) return sendJson(response, 429, { error: "benchmark_already_running" });
    if (Date.now() - lastStartedAt < 1500) {
      return sendJson(response, 429, { error: "benchmark_cooldown" });
    }

    running = true;
    lastStartedAt = Date.now();
    try {
      const result = await runArgon2Benchmark(profileName);
      return sendJson(response, 200, result);
    } catch (error) {
      // Only the error class and profile are safe to log.
      console.warn("FSF_AUTH_BENCH_ERROR", JSON.stringify({
        event: "argon2_benchmark_failed",
        profile: profileName,
        error_name: error instanceof Error ? error.name : "UnknownError"
      }));
      return sendJson(response, 500, {
        error: "benchmark_execution_failed",
        error_name: error instanceof Error ? error.name : "UnknownError"
      });
    } finally {
      running = false;
    }
  });
}

if (import.meta.url === new URL(process.argv[1] || "", "file:").href) {
  const server = createBenchmarkServer();
  server.listen(PORT, HOST, () => {
    console.log(JSON.stringify({ event: "benchmark_service_started", host: HOST, port: PORT }));
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 5_000;
  server.keepAliveTimeout = 5_000;
}
