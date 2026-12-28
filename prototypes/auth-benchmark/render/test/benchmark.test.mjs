import test from "node:test";
import assert from "node:assert/strict";
import { safeSecretEqual, runArgon2Benchmark } from "../server.mjs";

test("benchmark token comparison is exact and rejects absent values", () => {
  assert.equal(safeSecretEqual("a".repeat(40), "a".repeat(40)), true);
  assert.equal(safeSecretEqual("a".repeat(40), "b".repeat(40)), false);
  assert.equal(safeSecretEqual("short", "a".repeat(40)), false);
  assert.equal(safeSecretEqual(undefined, "a".repeat(40)), false);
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
