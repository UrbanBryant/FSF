import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { rm, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createPasswordRecord } from "../lib/pages-functions/auth.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const wranglerConfigPath = path.join(root, "wrangler.toml");
const devVarsPath = path.join(root, ".dev.vars");
const pepper = "FSF-LOCAL-API-TEST-PEPPER-ONLY-2026";
const password = "FSF-Local-Developer-Password-2026!";
const newPassword = "FSF-Local-Developer-Password-2027!";
const email = "developer@example.test";
const adminId = "local-test-developer";
const databaseName = "fsf-api-integration-test";
const databaseId = "00000000-0000-0000-0000-000000000000";
const persistPath = ".wrangler/api-integration-test-state";
const port = 18788;
const baseUrl = "http://127.0.0.1:" + port;

function wrangler(args, timeout = 120_000) {
  const result = spawnSync("npx", ["--yes", "wrangler@4.0.0", ...args], {
    cwd: root,
    encoding: "utf8",
    timeout,
    maxBuffer: 10 * 1024 * 1024,
    env: { ...process.env, NO_COLOR: "1", WRANGLER_SEND_METRICS: "false" }
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      "Wrangler command failed: wrangler " + args.join(" ") + "\n" +
      (result.error?.message || "") + "\n" + (result.stdout || "") + "\n" + (result.stderr || "")
    );
  }
  return (result.stdout || "") + "\n" + (result.stderr || "");
}

async function jsonRequest(route, options = {}) {
  return fetch(baseUrl + route, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    ...options
  });
}

const config = [
  'name = "fsf-pages-api-integration-test"',
  'compatibility_date = "2026-12-29"',
  'pages_build_output_dir = "./dist"',
  "",
  "[[d1_databases]]",
  'binding = "DB"',
  'database_name = "' + databaseName + '"',
  'database_id = "' + databaseId + '"',
  ""
].join("\n");

let configCreated = false;
let varsCreated = false;
let child;
let output = "";
let spawnError = null;

try {
  await writeFile(wranglerConfigPath, config, { flag: "wx" });
  configCreated = true;
  await writeFile(devVarsPath, "AUTH_RATE_LIMIT_PEPPER=" + pepper + "\n", { flag: "wx", mode: 0o600 });
  varsCreated = true;

  // Both migrations run only against Wrangler's local D1 emulator.
  console.log("Applying migration 0001 to local D1.");
  wrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistPath, "--yes", "--file", "migrations/0001_initial.sql"]);
  console.log("Applied migration 0001 to local D1.");
  wrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistPath, "--yes", "--file", "migrations/0002_add_photo_admin.sql"]);
  console.log("Applied migration 0002 to local D1.");

  const record = await createPasswordRecord(password);
  const seedSql =
    "INSERT INTO admin_users " +
    "(id, email, role, password_salt, password_hash, password_iterations, active) VALUES (" +
    "'" + adminId + "', '" + email + "', 'developer', '" + record.salt + "', '" + record.hash + "', " + record.iterations + ", 1)";
  wrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistPath, "--yes", "--command", seedSql]);
  console.log("Seeded one synthetic developer account in local D1.");

  child = spawn("npx", [
    "--yes", "wrangler@4.0.0",
    "pages", "dev",
    "--d1", "DB=" + databaseId,
    "--persist-to", persistPath,
    "--ip", "127.0.0.1",
    "--port", String(port)
  ], {
    cwd: root,
    env: { ...process.env, NO_COLOR: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32"
  });

  child.on("error", error => {
    spawnError = error;
    output = (output + "\nSpawn error: " + error.message).slice(-12000);
  });
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", chunk => { output = (output + chunk).slice(-12000); });
  child.stderr.on("data", chunk => { output = (output + chunk).slice(-12000); });

  console.log("Started local Pages Functions runtime; waiting for /api/auth/status.");
  let ready = false;
  const deadline = Date.now() + 75_000;
  while (Date.now() < deadline) {
    if (spawnError) throw new Error("Could not start Pages local runtime: " + spawnError.message + "\n" + output);
    if (child.exitCode !== null) throw new Error("Pages local runtime exited (" + child.exitCode + "):\n" + output);
    try {
      const response = await jsonRequest("/api/auth/status", { signal: AbortSignal.timeout(2_000) });
      if (response.status === 503) {
        throw new Error("Pages API returned 503 while checking D1 binding DB: " + await response.text() + "\n" + output);
      }
      if (response.status === 200) {
        const state = await response.json();
        assert.deepEqual(state, { setup_required: false });
        ready = true;
        break;
      }
    } catch {
      // The local Pages/workerd process is still starting.
    }
    await delay(250);
  }
  assert.ok(ready, "Pages API did not become ready:\n" + output);

  const anonymousSession = await jsonRequest("/api/admin/session");
  assert.equal(anonymousSession.status, 401);

  const anonymousPhotos = await jsonRequest("/api/admin/photos");
  assert.equal(anonymousPhotos.status, 401);

  const missingOrigin = await jsonRequest("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  assert.equal(missingOrigin.status, 403, "Auth mutations must reject requests without a same-origin Origin header");

  const origin = { origin: baseUrl };
  const wrongPassword = await jsonRequest("/api/auth/login", {
    method: "POST",
    headers: { ...origin, "content-type": "application/json" },
    body: JSON.stringify({ email, password: "incorrect-password" })
  });
  assert.equal(wrongPassword.status, 401);

  const login = await jsonRequest("/api/auth/login", {
    method: "POST",
    headers: { ...origin, "content-type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  assert.equal(login.status, 200);
  const loginData = await login.json();
  assert.deepEqual(loginData, { id: adminId, email, role: "developer" });
  const loginCookieHeader = login.headers.get("set-cookie") || "";
  assert.ok(loginCookieHeader.includes("__Host-fsf_admin_session="));
  assert.ok(loginCookieHeader.includes("HttpOnly"));
  assert.ok(loginCookieHeader.includes("Secure"));
  assert.ok(loginCookieHeader.includes("SameSite=Strict"));
  const loginCookie = loginCookieHeader.split(";")[0];

  const session = await jsonRequest("/api/admin/session", {
    headers: { cookie: loginCookie }
  });
  assert.equal(session.status, 200);
  assert.deepEqual(await session.json(), { id: adminId, email, role: "developer" });

  const photos = await jsonRequest("/api/admin/photos", {
    headers: { cookie: loginCookie }
  });
  assert.equal(photos.status, 200);
  assert.deepEqual(await photos.json(), { photos: [] });

  const gallery = await jsonRequest("/api/gallery");
  assert.equal(gallery.status, 200);
  assert.deepEqual(await gallery.json(), { photos: [] });

  const passwordChange = await jsonRequest("/api/admin/password", {
    method: "POST",
    headers: { ...origin, cookie: loginCookie, "content-type": "application/json" },
    body: JSON.stringify({ current_password: password, new_password: newPassword })
  });
  assert.equal(passwordChange.status, 200);
  assert.deepEqual(await passwordChange.json(), {
    success: true,
    message: "Mot de passe modifié. Reconnectez-vous."
  });
  assert.ok((passwordChange.headers.get("set-cookie") || "").includes("Max-Age=0"));

  const revokedSession = await jsonRequest("/api/admin/session", {
    headers: { cookie: loginCookie }
  });
  assert.equal(revokedSession.status, 401, "Changing a password must revoke existing sessions");

  const newLogin = await jsonRequest("/api/auth/login", {
    method: "POST",
    headers: { ...origin, "content-type": "application/json" },
    body: JSON.stringify({ email, password: newPassword })
  });
  assert.equal(newLogin.status, 200);
  const newCookie = (newLogin.headers.get("set-cookie") || "").split(";")[0];
  assert.ok(newCookie.startsWith("__Host-fsf_admin_session="));

  const logout = await jsonRequest("/api/auth/logout", {
    method: "POST",
    headers: { ...origin, cookie: newCookie }
  });
  assert.equal(logout.status, 200);
  assert.deepEqual(await logout.json(), { success: true });
  assert.ok((logout.headers.get("set-cookie") || "").includes("Max-Age=0"));

  const loggedOutSession = await jsonRequest("/api/admin/session", {
    headers: { cookie: newCookie }
  });
  assert.equal(loggedOutSession.status, 401, "Logout must invalidate the D1 session");

  console.log("Pages API integration passed under local workerd: D1 binding, login, same-origin CSRF guard, secure session cookie, admin session, photo API, gallery API, password change/session revocation, re-login and logout.");
} finally {
  if (child && child.exitCode === null) {
    const signalProcessGroup = signal => {
      try {
        if (process.platform !== "win32" && child.pid) process.kill(-child.pid, signal);
        else child.kill(signal);
      } catch {
        // The process may have exited between the status check and signal.
      }
    };
    signalProcessGroup("SIGTERM");
    await Promise.race([
      new Promise(resolve => child.once("exit", resolve)),
      delay(5_000)
    ]);
    if (child.exitCode === null) {
      signalProcessGroup("SIGKILL");
      await Promise.race([
        new Promise(resolve => child.once("exit", resolve)),
        delay(1_000)
      ]);
    }
  }
  if (varsCreated) await rm(devVarsPath, { force: true });
  if (configCreated) await rm(wranglerConfigPath, { force: true });
}
