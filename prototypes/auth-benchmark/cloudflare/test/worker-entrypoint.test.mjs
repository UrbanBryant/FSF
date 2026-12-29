import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { open, rm } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const varsPath = path.join(root, ".dev.vars");
const token = "ci-only-worker-entrypoint-token-40-chars";
const port = 18787;
const baseUrl = `http://127.0.0.1:${port}`;

test("Wrangler local workerd loads the real worker entrypoint and precompiled WASM", { timeout: 120_000 }, async () => {
  let varsHandle;
  let child;
  let createdVarsFile = false;
  let spawnError = null;

  try {
    varsHandle = await open(varsPath, "wx", 0o600);
    createdVarsFile = true;
    await varsHandle.writeFile(`AUTH_BENCH_TOKEN=${token}\n`, "utf8");
    await varsHandle.close();
    varsHandle = null;

    const wranglerPath = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");
    child = spawn(process.execPath, [
      wranglerPath,
      "dev",
      "--local",
      "--ip", "127.0.0.1",
      "--port", String(port),
      "--log-level", "error"
    ], {
      cwd: root,
      env: { ...process.env, NO_COLOR: "1" },
      stdio: ["ignore", "pipe", "pipe"]
    });

    let output = "";
    child.on("error", error => {
      spawnError = error;
      output = (output + `\nSpawn error: ${error.message}`).slice(-8000);
    });
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", chunk => { output = (output + chunk).slice(-8000); });
    child.stderr.on("data", chunk => { output = (output + chunk).slice(-8000); });

    let healthResponse;
    const deadline = Date.now() + 75_000;
    while (Date.now() < deadline) {
      if (spawnError) {
        throw new Error(`Could not start the local Wrangler entrypoint: ${spawnError.message}\n${output}`);
      }
      if (child.exitCode !== null) {
        throw new Error(`wrangler dev exited with code ${child.exitCode}:\n${output}`);
      }
      try {
        healthResponse = await fetch(`${baseUrl}/healthz`, { signal: AbortSignal.timeout(2_000) });
        if (healthResponse.status === 200) break;
      } catch {
        // The local workerd process is still starting.
      }
      await delay(250);
    }

    assert.ok(healthResponse && healthResponse.status === 200, `Worker entrypoint did not become healthy:\n${output}`);
    assert.deepEqual(await healthResponse.json(), { ok: true, service: "fsf-auth-benchmark" });

    const unauthorized = await fetch(`${baseUrl}/benchmark/pbkdf2-100k`, { method: "POST" });
    assert.equal(unauthorized.status, 401);

    const badBody = await fetch(`${baseUrl}/benchmark/pbkdf2-100k`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: "not-accepted"
    });
    assert.equal(badBody.status, 415);

    const pbkdf2 = await fetch(`${baseUrl}/benchmark/pbkdf2-100k`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(pbkdf2.status, 200);
    const pbkdf2Result = await pbkdf2.json();
    assert.equal(pbkdf2Result.iterations, 100_000);
    assert.equal(pbkdf2Result.verified, true);

    const pbkdf2Compatibility = await fetch(`${baseUrl}/benchmark/pbkdf2-310k-compat`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(pbkdf2Compatibility.status, 200);
    const compatibilityResult = await pbkdf2Compatibility.json();
    assert.equal(compatibilityResult.algorithm, "PBKDF2-HMAC-SHA256");
    assert.equal(compatibilityResult.iterations, 310_000);
    assert.equal(typeof compatibilityResult.supported, "boolean");
    if (compatibilityResult.supported) {
      assert.equal(compatibilityResult.verified, true);
      assert.equal(compatibilityResult.error_name, null);
    } else {
      assert.equal(compatibilityResult.verified, false);
      assert.ok(compatibilityResult.error_name);
    }
    console.log(`PBKDF2 310k workerd compatibility: supported=${compatibilityResult.supported}, error=${compatibilityResult.error_name}`);

    for (const profile of ["constructor", "toString", "__proto__", "valueOf"]) {
      const response = await fetch(`${baseUrl}/benchmark/argon2id?profile=${encodeURIComponent(profile)}`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}` }
      });
      assert.equal(response.status, 404, `prototype key ${profile} must not be treated as a valid profile`);
    }
  } finally {
    if (child && child.exitCode === null) {
      child.kill("SIGTERM");
      await Promise.race([
        new Promise(resolve => child.once("exit", resolve)),
        delay(5_000)
      ]);
      if (child.exitCode === null) child.kill("SIGKILL");
    }
    if (varsHandle) await varsHandle.close();
    if (createdVarsFile) await rm(varsPath, { force: true });
  }
});
