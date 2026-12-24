import { json, newId, readAdmin } from "../../../../../lib/pages-functions/http.js";

export async function onRequestPost(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);\n  if (admin.role === "technique") return json({ error: "Le rôle technique ne peut pas publier. Demandez à un éditeur ou au principal." }, 403);
  const photo = await context.env.DB.prepare(
    "SELECT status, consent_confirmed, alt_text FROM photos WHERE id = ? LIMIT 1"
  ).bind(context.params.id).first();
  if (!photo) return json({ error: "Photo introuvable." }, 404);
  if (photo.status !== "draft") return json({ error: "Seuls les brouillons peuvent être publiés." }, 409);
  if (photo.consent_confirmed !== 1 || !String(photo.alt_text || "").trim()) {
    return json({ error: "La publication exige la confirmation du consentement et un texte alternatif descriptif." }, 400);
  }

  const now = new Date().toISOString();
  try {
    await context.env.DB.batch([
      context.env.DB.prepare(
        "UPDATE photos SET status = 'published', published_at = ?, updated_at = ?, updated_by = ? WHERE id = ? AND status = 'draft'"
      ).bind(now, now, admin.id, context.params.id),
      context.env.DB.prepare(
        "INSERT INTO audit_events (id, actor_id, action, photo_id) VALUES (?, ?, 'photo_published', ?)"
      ).bind(newId(), admin.id, context.params.id)
    ]);
  } catch {
    return json({ error: "Publication refusée par les contrôles de sécurité." }, 400);
  }
  return json({ success: true, published_at: now });
}
