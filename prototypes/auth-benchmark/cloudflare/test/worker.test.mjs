import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import Argon2, { Argon2Type, Argon2Version } from "@phi-ag/argon2";
import { createWorker } from "../src/handler.js";

const wasmBytes = await readFile(new URL(import.meta.resolve("@phi-ag/argon2/argon2.wasm")));
const { instance } = await WebAssembly.instantiate(wasmBytes);
const argon2 = new Argon2(instance);
const worker = createWorker(argon2);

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

test("benchmark routes reject request bodies", async () => {
  const response = await worker.fetch(new Request(`${base}/benchmark/pbkdf2-100k`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: "must-not-be-accepted"
  }), env);
  assert.equal(response.status, 415);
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

const expectedProfiles = {
  "owasp-46m": { memory_kib: 47_104, iterations: 1, parallelism: 1 },
  "owasp-19m": { memory_kib: 19_456, iterations: 2, parallelism: 1 }
};

for (const [profile, expected] of Object.entries(expectedProfiles)) {
  test(`Argon2id ${profile} hashes and verifies with unchanged parameters`, async () => {
    const response = await worker.fetch(new Request(`${base}/benchmark/argon2id?profile=${profile}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` }
    }), env);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.profile, profile);
    assert.equal(result.algorithm, "Argon2id");
    assert.equal(result.memory_kib, expected.memory_kib);
    assert.equal(result.iterations, expected.iterations);
    assert.equal(result.parallelism, expected.parallelism);
    assert.equal(result.verified, true);
    assert.ok(result.hash_ms > 0);
    assert.ok(result.verify_ms > 0);
    assert.equal(Object.hasOwn(result, "hash"), false);
    assert.equal(Object.hasOwn(result, "salt"), false);
  });
}

test("Argon2 implementation uses Argon2id version 1.3", () => {
  assert.equal(Argon2Type.Argon2id, 2);
  assert.equal(Argon2Version.Version13, 0x13);
});
