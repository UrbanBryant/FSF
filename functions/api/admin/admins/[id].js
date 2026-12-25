import { json, newId, readAdmin, isPrimary } from "../../../../lib/pages-functions/http.js";
import { generateSecret, sha256Hex } from "../../../../lib/pages-functions/auth.js";

export async function onRequestPost(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  const target = await context.env.DB.prepare(
    "SELECT id, role, active FROM admin_users WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();
  if (!target) return json({ error: "Compte introuvable." }, 404);
  if (target.role !== "technical_admin") {
    return json({ error: "Le code du Développeur nécessite une procédure de récupération dédiée." }, 403);
  }
  if (target.id === admin.id) {
    return json({ error: "Pour renouveler votre propre code, demandez au Développeur ou utilisez la procédure de récupération." }, 409);
  }
  if (target.active !== 1) return json({ error: "Le compte doit être actif pour renouveler son code." }, 409);

  const accessKey = generateSecret();
  const keyHash = await sha256Hex(accessKey);
  const now = new Date().toISOString();
  await context.env.DB.batch([
    context.env.DB.prepare(
      "UPDATE admin_users SET access_key_hash = ?, access_key_rotated_at = ?, updated_at = ? WHERE id = ?"
    ).bind(keyHash, now, now, target.id),
    context.env.DB.prepare(
      "UPDATE auth_sessions SET revoked_at = ? WHERE admin_id = ? AND revoked_at IS NULL"
    ).bind(now, target.id),
    context.env.DB.prepare(
      "INSERT INTO audit_events (id, actor_id, action, target_admin_id) VALUES (?, ?, 'admin_key_rotated', ?)"
    ).bind(newId(), admin.id, target.id)
  ]);
  return json({
    success: true,
    access_key: accessKey,
    warning: "Le nouveau code est affiché une seule fois. L'ancien code ne fonctionne plus."
  });
}

export async function onRequestDelete(context) {
  const admin = readAdmin(context);
  if (!isPrimary(admin)) return json({ error: "Seul le Développeur peut désactiver un compte Administrateur." }, 403);
  if (context.params.id === admin.id) return json({ error: "Le compte Développeur ne peut pas être désactivé ici." }, 409);

  const target = await context.env.DB.prepare(
    "SELECT id, role, active FROM admin_users WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();
  if (!target) return json({ error: "Compte introuvable." }, 404);
  if (target.role !== "technical_admin") {
    return json({ error: "Cette opération est réservée aux comptes Administrateur." }, 403);
  }
  if (target.active === 0) return json({ success: true, already_inactive: true });

  const now = new Date().toISOString();
  await context.env.DB.batch([
    context.env.DB.prepare(
      "UPDATE admin_users SET active = 0, updated_at = ? WHERE id = ?"
    ).bind(now, target.id),
    context.env.DB.prepare(
      "UPDATE auth_sessions SET revoked_at = ? WHERE admin_id = ? AND revoked_at IS NULL"
    ).bind(now, target.id),
    context.env.DB.prepare(
      "INSERT INTO audit_events (id, actor_id, action, target_admin_id) VALUES (?, ?, 'admin_disabled', ?)"
    ).bind(newId(), admin.id, target.id)
  ]);
  return json({ success: true });
}
