import { json } from "../../../lib/pages-functions/http.js";

// Public bootstrap is intentionally disabled. The first principal must be inserted
// manually in D1 using the local-only PBKDF2 generator.
export async function onRequestPost() {
  return json({ error: "Initialisez le premier compte directement dans la Console D1 avec /admin/hash-generator.html." }, 403);
}
