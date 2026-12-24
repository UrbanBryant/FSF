import { json, newId, readAdmin } from "../../../../lib/pages-functions/http.js";
import { normalizeJpegOnServer } from "../../../../lib/pages-functions/jpeg-codec.mjs";

const MAX_BYTES = 500_000;
const MAX_MULTIPART_BYTES = 600_000;

export async function onRequestGet(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  const status = new URL(context.request.url).searchParams.get("status");
  const allowed = ["draft", "published"];
  let query = "SELECT id, caption, alt_text, status, consent_confirmed, file_size_bytes, width_px, height_px, created_at, published_at FROM photos ORDER BY created_at DESC LIMIT 200";
  let result;
  if (allowed.includes(status)) {
    query = "SELECT id, caption, alt_text, status, consent_confirmed, file_size_bytes, width_px, height_px, created_at, published_at FROM photos WHERE status = ? ORDER BY created_at DESC LIMIT 200";
    result = await context.env.DB.prepare(query).bind(status).all();
  } else {
    result = await context.env.DB.prepare(query).all();
  }
  return json({ photos: result.results || [] });
}

export async function onRequestPost(context) {
  const admin = readAdmin(context);
  if (!admin) return json({ error: "Authentification requise." }, 401);
  if (!context.env.PHOTOS) return json({ error: "Stockage photo non configuré." }, 503);

  const declaredLength = Number(context.request.headers.get("content-length") || 0);
  if (declaredLength > MAX_MULTIPART_BYTES) {
    return json({ error: "Le formulaire dépasse la taille autorisée." }, 413);
  }

  let rawBody;
  try {
    const reader = context.request.body?.getReader();
    if (!reader) return json({ error: "Formulaire photo vide." }, 400);
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_MULTIPART_BYTES) {
        await reader.cancel();
        return json({ error: "Le formulaire dépasse la taille autorisée." }, 413);
      }
      chunks.push(value);
    }
    rawBody = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      rawBody.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } catch {
    return json({ error: "Lecture du formulaire impossible." }, 400);
  }

  let form;
  try {
    const formRequest = new Request(context.request.url, {
      method: "POST",
      headers: { "content-type": context.request.headers.get("content-type") || "" },
      body: rawBody
    });
    form = await formRequest.formData();
  } catch {
    return json({ error: "Formulaire photo illisible." }, 400);
  }

  const file = form.get("file");
  if (!(file instanceof File)) return json({ error: "Aucune photo traitée n'a été reçue." }, 400);
  if (file.type !== "image/jpeg" || file.size < 1 || file.size >= MAX_BYTES) {
    return json({ error: "La photo doit être un JPEG optimisé de moins de 500 Ko." }, 400);
  }

  const receivedBytes = new Uint8Array(await file.arrayBuffer());
  if (receivedBytes.byteLength !== file.size || receivedBytes.byteLength >= MAX_BYTES) {
    return json({ error: "La taille réelle de la photo est invalide." }, 400);
  }

  let normalized;
  try {
    normalized = await normalizeJpegOnServer(receivedBytes);
  } catch (error) {
    const message = error && typeof error.message === "string" ? error.message : "";
    if (message.includes("moteur de validation JPEG")) {
      return json({ error: "Le service de validation des photos est temporairement indisponible." }, 503);
    }
    return json({ error: message || "La photo JPEG n'a pas passé la validation complète." }, 400);
  }

  // Seul le JPEG décodé et réencodé côté serveur est envoyé vers R2.
  const safeBytes = normalized.bytes;
  const caption = String(form.get("caption") || "").trim().slice(0, 500);
  const altText = String(form.get("alt_text") || "").trim().slice(0, 300);
  const consentConfirmed = form.get("consent_confirmed") === "true" ? 1 : 0;
  const id = newId();
  const objectKey = "gallery/" + id + ".jpg";
  const now = new Date().toISOString();

  try {
    await context.env.PHOTOS.put(objectKey, safeBytes, {
      httpMetadata: { contentType: "image/jpeg", cacheControl: "private, no-store" },
      customMetadata: { photoId: id }
    });
    await context.env.DB.batch([
      context.env.DB.prepare(
        "INSERT INTO photos (id, object_key, mime_type, file_size_bytes, width_px, height_px, caption, alt_text, status, consent_confirmed, created_by, updated_by, created_at, updated_at) VALUES (?, ?, 'image/jpeg', ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?)"
      ).bind(id, objectKey, safeBytes.byteLength, normalized.width, normalized.height, caption, altText, consentConfirmed, admin.id, admin.id, now, now),
      context.env.DB.prepare(
        "INSERT INTO audit_events (id, actor_id, action, photo_id) VALUES (?, ?, 'photo_uploaded', ?)"
      ).bind(newId(), admin.id, id)
    ]);
  } catch {
    try { await context.env.PHOTOS.delete(objectKey); } catch {}
    return json({ error: "La photo n'a pas pu être enregistrée. Aucun brouillon n'a été créé." }, 500);
  }

  return json({
    id,
    status: "draft",
    width_px: normalized.width,
    height_px: normalized.height,
    file_size_bytes: safeBytes.byteLength
  }, 201);
}
