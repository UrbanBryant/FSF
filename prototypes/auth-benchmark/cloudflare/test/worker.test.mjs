import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const token = "local-only-benchmark-token-with-40-characters";
const env = { AUTH_BENCH_TOKEN: token };
const base = "https://benchmark.example";

test("health endpoint is public and reveals no account data", async () => {
  const response = await worker.fetch(new Request(`${base}/healthz`), {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, service: "fsf-auth-benchmark" });
});

test("benchmark routes require the dedicated token", async () => {
  const response = await worker.fetch(new Request(`${base}/benchmark/pbkdf2-100k`, { method: "POST" }), env);
  assert.equal(response.status, 401);
});

test("PBKDF2 100k test vector verifies under the local test runtime", async () => {
  const response = await worker.fetch(new Request(`${base}/benchmark/pbkdf2-100k`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` }
  }), env);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.algorithm, "PBKDF2-HMAC-SHA256");
  assert.equal(result.iterations, 100_000);
  assert.equal(result.verified, true);
});

for (const profile of ["owasp-19m", "owasp-46m"]) {
  test(`Argon2id ${profile} hashes and verifies in the local test runtime`, async () => {
    const response = await worker.fetch(new Request(`${base}/benchmark/argon2id?profile=${profile}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` }
    }), env);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.profile, profile);
    assert.equal(result.algorithm, "Argon2id");
    assert.equal(result.verified, true);
    assert.ok(result.hash_ms > 0);
    assert.ok(result.verify_ms > 0);
    assert.equal(Object.hasOwn(result, "hash"), false);
    assert.equal(Object.hasOwn(result, "salt"), false);
  });
}
