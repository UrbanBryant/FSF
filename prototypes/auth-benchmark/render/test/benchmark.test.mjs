import test from "node:test";
import assert from "node:assert/strict";
import { safeSecretEqual, runArgon2Benchmark, createBenchmarkServer } from "../server.mjs";

test("benchmark token comparison is exact and rejects absent values", () => {
  assert.equal(safeSecretEqual("a".repeat(40), "a".repeat(40)), true);
  assert.equal(safeSecretEqual("a".repeat(40), "b".repeat(40)), false);
  assert.equal(safeSecretEqual("short", "a".repeat(40)), false);
  assert.equal(safeSecretEqual(undefined, "a".repeat(40)), false);
});

for (const invalidProfile of ["constructor", "toString", "__proto__", "valueOf"]) {
  test(`Render profile selection rejects inherited key ${invalidProfile}`, async () => {
    await assert.rejects(runArgon2Benchmark(invalidProfile), /Unsupported benchmark profile/);
  });
}

test("Render API returns 404 for inherited profile keys, never a benchmark 500", async () => {
  const token = "render-local-only-benchmark-token-over-32";
  const server = createBenchmarkServer({ token });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    const address = server.address();
    for (const profile of ["constructor", "toString", "__proto__", "valueOf"]) {
      const response = await fetch(`http://127.0.0.1:${address.port}/benchmark/argon2id?profile=${profile}`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}` }
      });
      assert.equal(response.status, 404, `profile key ${profile} must be rejected`);
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

for (const profile of ["owasp-19m", "owasp-46m"]) {
  test(`Argon2id ${profile} hashes and verifies the synthetic test password`, async () => {
    const result = await runArgon2Benchmark(profile);
    assert.equal(result.algorithm, "Argon2id");
    assert.equal(result.profile, profile);
    assert.equal(result.parallelism, 1);
    assert.equal(result.verified, true);
    assert.ok(result.hash_ms > 0);
    assert.ok(result.verify_ms > 0);
    assert.ok(result.total_ms >= result.hash_ms);
    assert.equal(Object.hasOwn(result, "hash"), false);
    assert.equal(Object.hasOwn(result, "salt"), false);
    assert.equal(Object.hasOwn(result, "password"), false);
  });
}
