import assert from "node:assert/strict";
import { readJsonBody } from "../lib/pages-functions/http.js";

const valid = new Request("https://example.org/api/admin/example", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ caption: "Photo de solidarité", consent_confirmed: true })
});
assert.deepEqual(await readJsonBody(valid, 4096), {
  caption: "Photo de solidarité",
  consent_confirmed: true
});

const unicode = new Request("https://example.org/api/admin/example", {
  method: "POST",
  body: JSON.stringify({ caption: "é" })
});
assert.deepEqual(await readJsonBody(unicode, 64), { caption: "é" });

const oversized = new Request("https://example.org/api/admin/example", {
  method: "POST",
  body: JSON.stringify({ caption: "x".repeat(2048) })
});
await assert.rejects(
  () => readJsonBody(oversized, 256),
  error => error.code === "REQUEST_TOO_LARGE"
);

const malformed = new Request("https://example.org/api/admin/example", {
  method: "POST",
  body: "{not-json"
});
await assert.rejects(
  () => readJsonBody(malformed, 256),
  error => error.code === "INVALID_JSON"
);

const missing = new Request("https://example.org/api/admin/example", { method: "GET" });
await assert.rejects(
  () => readJsonBody(missing, 256),
  error => error.code === "INVALID_REQUEST_BODY"
);

console.log("Bounded JSON request body tests passed.");
