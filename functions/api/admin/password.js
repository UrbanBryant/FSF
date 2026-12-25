import { json, readJsonBody } from "../../../lib/pages-functions/http.js";
import { createPasswordRecord, validPassword, verifyPassword } from "../../../lib/pages-functions/auth.js";

export async function onRequestPost(context) {
  const admin = context.data?.admin;
  if (!admin) return json({ error: "Authentification requise." }, 401);
  let body;
  try { body = await readJsonBody(context.request, 4096); }
  catch (error) {
    return json(
      { error: error.code === "REQUEST_TOO_LARGE" ? "Requête trop volumineuse." : "Requête invalide." },
      error.code === "REQUEST_TOO_LARGE" ? 413 : 400
    );
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Requête invalide." }, 400);
  if (!validPassword(body.new_password)) return json({ error: "Le nouveau mot de passe doit contenir au moins 12 caractères." }, 400);
  const current = await context.env.DB.prepare("SELECT password_salt, password_hash, password_iterations FROM admin_users WHERE id = ? AND active = 1").bind(admin.id).first();
  if (!current || !(await verifyPassword(String(body.current_password || ""), current))) {
    return json({ error: "Le mot de passe actuel est incorrect." }, 401);
  }
  const record = await createPasswordRecord(body.new_password);
  await context.env.DB.batch([
    context.env.DB.prepare("UPDATE admin_users SET password_salt = ?, password_hash = ?, password_iterations = ?, updated_at = ? WHERE id = ?")
      .bind(record.salt, record.hash, record.iterations, new Date().toISOString(), admin.id),
    context.env.DB.prepare("DELETE FROM admin_sessions WHERE admin_id = ?").bind(admin.id)
  ]);
  return json({ success: true, message: "Mot de passe modifié. Reconnectez-vous." }, 200, { "set-cookie": "__Host-fsf_admin_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict" });
}
