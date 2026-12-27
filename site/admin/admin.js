const $ = (id) => document.getElementById(id);
let processedBlob = null;
let previewUrl = null;
let currentRole = null;

async function api(url, options = {}) {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store", ...options });
  const type = response.headers.get("content-type") || "";
  const data = type.includes("application/json") ? await response.json() : {};
  if (!response.ok) throw new Error(data.error || "Une erreur est survenue.");
  return data;
}

function message(id, text, kind = "") {
  const element = $(id);
  element.textContent = text;
  element.className = `message ${kind}`;
}

function formatBytes(bytes) {
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} Ko` : `${(bytes / 1024 / 1024).toFixed(2)} Mo`;
}

function resetPreview() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  processedBlob = null;
  $("preview-wrap").hidden = true;
  $("preview").removeAttribute("src");
  $("photo-meta").textContent = "";
  $("save-photo").disabled = true;
}

function canvasBlob(canvas, quality) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("La conversion de l'image a échoué.")), "image/jpeg", quality));
}

async function processPhoto(file) {
  if (!["image/jpeg", "image/png"].includes(file.type)) {
    throw new Error("Format non pris en charge. Choisissez une photo JPEG ou PNG. Les fichiers HEIC/HEIF ne sont pas encore activés.");
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Impossible de lire ou de corriger l'orientation de cette photo. Aucun fichier n'a été envoyé.");
  }

  try {
    const maxPixelScale = Math.sqrt(12_000_000 / (bitmap.width * bitmap.height));
    const scale = Math.min(1, 1200 / bitmap.width, maxPixelScale);
    const baseWidth = Math.max(1, Math.floor(bitmap.width * scale));
    const baseHeight = Math.max(1, Math.floor(bitmap.height * scale));
    const sizes = [1, .92, .84, .76, .68];
    let best = null;

    for (const factor of sizes) {
      const width = Math.max(1, Math.round(baseWidth * factor));
      const height = Math.max(1, Math.round(baseHeight * factor));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) throw new Error("Le navigateur ne permet pas de traiter cette image.");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);

      for (const quality of [.82, .76, .70, .64, .58, .52]) {
        const blob = await canvasBlob(canvas, quality);
        if (blob.size < 500000) {
          if (!best || blob.size < best.blob.size) best = { blob, width, height };
          if (blob.size <= 300000) return best;
        }
      }
      if (best && best.blob.size < 500000) break;
    }

    if (best && best.blob.size < 500000) return best;
    throw new Error("La photo reste trop volumineuse après compression. Choisissez une autre image. L'original n'a pas été envoyé.");
  } finally {
    bitmap.close();
  }
}

$("photo-file").addEventListener("change", async (event) => {
  resetPreview();
  message("upload-message", "");
  const file = event.target.files?.[0];
  if (!file) return;
  $("save-photo").disabled = true;
  message("upload-message", "Traitement automatique de la photo…");
  try {
    const result = await processPhoto(file);
    processedBlob = result.blob;
    previewUrl = URL.createObjectURL(processedBlob);
    $("preview").src = previewUrl;
    $("preview-wrap").hidden = false;
    $("photo-meta").textContent = `Photo prête : ${result.width} × ${result.height} px · ${formatBytes(processedBlob.size)}`;
    $("save-photo").disabled = false;
    message("upload-message", "La photo est prête. Vérifiez l'aperçu et les informations avant l'envoi.", "success");
  } catch (error) {
    message("upload-message", error.message, "error");
  }
});

$("save-photo").addEventListener("click", async () => {
  if (!processedBlob || processedBlob.size >= 500000) return;
  const button = $("save-photo");
  button.disabled = true;
  message("upload-message", "Enregistrement du brouillon…");
  try {
    const form = new FormData();
    form.append("file", processedBlob, "photo-optimisee.jpg");
    form.append("caption", $("caption").value);
    form.append("alt_text", $("alt-text").value);
    form.append("consent_confirmed", String($("consent").checked));
    await api("/api/admin/photos", { method: "POST", body: form });
    message("upload-message", "Photo enregistrée comme brouillon. Elle n'est pas encore visible sur le site.", "success");
    $("photo-file").value = "";
    $("caption").value = "";
    $("alt-text").value = "";
    $("consent").checked = false;
    resetPreview();
    await loadPhotos();
  } catch (error) {
    message("upload-message", error.message, "error");
    button.disabled = false;
  }
});

function renderPhoto(photo) {
  const card = document.createElement("article");
  card.className = "photo-card";
  const image = document.createElement("img");
  image.src = `/api/admin/photos/${encodeURIComponent(photo.id)}`;
  image.alt = photo.alt_text || "Aperçu de la photo";
  const details = document.createElement("div");
  const heading = document.createElement("h3");
  heading.textContent = photo.caption || "Photo sans légende";
  const meta = document.createElement("p");
  meta.textContent = `${photo.width_px} × ${photo.height_px} px · ${formatBytes(photo.file_size_bytes)}`;
  const status = document.createElement("p");
  status.className = "status";
  status.textContent = photo.status === "published"
    ? "Publiée"
    : (photo.developer_review_required === 1 ? "Brouillon — vérification développeur" : "Brouillon");

  const editor = document.createElement("details");
  editor.className = "photo-editor";
  const summary = document.createElement("summary");
  summary.textContent = "Modifier les informations";
  const editForm = document.createElement("form");
  const captionLabel = document.createElement("label");
  captionLabel.className = "field";
  captionLabel.append(document.createTextNode("Légende"));
  const captionInput = document.createElement("input");
  captionInput.type = "text";
  captionInput.maxLength = 500;
  captionInput.value = photo.caption || "";
  captionLabel.append(captionInput);
  const altLabel = document.createElement("label");
  altLabel.className = "field";
  altLabel.append(document.createTextNode("Texte alternatif"));
  const altInput = document.createElement("textarea");
  altInput.maxLength = 300;
  altInput.rows = 2;
  altInput.value = photo.alt_text || "";
  altLabel.append(altInput);
  const consentLabel = document.createElement("label");
  consentLabel.className = "consent";
  const consentInput = document.createElement("input");
  consentInput.type = "checkbox";
  consentInput.checked = photo.consent_confirmed === 1;
  consentLabel.append(consentInput, document.createTextNode("Autorisations nécessaires vérifiées"));
  const saveMeta = document.createElement("button");
  saveMeta.type = "submit";
  saveMeta.textContent = "Enregistrer";
  editForm.append(captionLabel, altLabel, consentLabel, saveMeta);
  editForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await api(`/api/admin/photos/${encodeURIComponent(photo.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ caption: captionInput.value, alt_text: altInput.value, consent_confirmed: consentInput.checked })
      });
      await loadPhotos();
    } catch (error) { alert(error.message); }
  });
  editor.append(summary, editForm);

  const actions = document.createElement("div");
  actions.className = "actions";

  if (photo.status === "draft") {
    if (photo.developer_review_required !== 1 || currentRole === "developer") {
      const publish = document.createElement("button");
      publish.textContent = photo.developer_review_required === 1 ? "Valider et republier" : "Publier";
      publish.disabled = !(photo.consent_confirmed === 1 && photo.alt_text?.trim());
      publish.addEventListener("click", async () => {
        try {
          await api(`/api/admin/photos/${encodeURIComponent(photo.id)}/publish`, { method: "POST" });
          await loadPhotos();
        } catch (error) { alert(error.message); }
      });
      actions.append(publish);
    } else {
      const waiting = document.createElement("p");
      waiting.className = "help warning";
      waiting.textContent = "Cette photo est conservée en brouillon et attend la décision du développeur.";
      actions.append(waiting);
    }

    if (currentRole === "developer") {
      const remove = document.createElement("button");
      remove.className = "danger";
      remove.textContent = "Supprimer définitivement";
      remove.addEventListener("click", async () => {
        if (!confirm("Supprimer définitivement cette photo et son fichier de la base D1 ? Cette action est irréversible.")) return;
        try {
          await api(`/api/admin/photos/${encodeURIComponent(photo.id)}/permanent`, { method: "DELETE" });
          await loadPhotos();
        } catch (error) { alert(error.message); }
      });
      actions.append(remove);
    } else if (photo.developer_review_required !== 1) {
      const sendToDeveloper = document.createElement("button");
      sendToDeveloper.className = "danger";
      sendToDeveloper.textContent = "Mettre en brouillon pour le développeur";
      sendToDeveloper.addEventListener("click", async () => {
        if (!confirm("Conserver la photo dans la base et la placer en brouillon pour vérification du développeur ?")) return;
        try {
          await api(`/api/admin/photos/${encodeURIComponent(photo.id)}`, { method: "DELETE" });
          await loadPhotos();
        } catch (error) { alert(error.message); }
      });
      actions.append(sendToDeveloper);
    }
  } else {
    const unpublish = document.createElement("button");
    unpublish.className = "secondary";
    unpublish.textContent = "Retirer la publication et conserver le brouillon";
    unpublish.addEventListener("click", async () => {
      if (!confirm("Retirer cette photo de la galerie publique ? Le fichier et ses informations seront conservés en brouillon pour le développeur.")) return;
      try {
        await api(`/api/admin/photos/${encodeURIComponent(photo.id)}/unpublish`, { method: "POST" });
        await loadPhotos();
      } catch (error) { alert(error.message); }
    });
    actions.append(unpublish);

    if (currentRole === "developer") {
      const remove = document.createElement("button");
      remove.className = "danger";
      remove.textContent = "Supprimer définitivement";
      remove.addEventListener("click", async () => {
        if (!confirm("Supprimer définitivement cette photo publiée et son fichier de la base D1 ? Cette action est irréversible.")) return;
        try {
          await api(`/api/admin/photos/${encodeURIComponent(photo.id)}/permanent`, { method: "DELETE" });
          await loadPhotos();
        } catch (error) { alert(error.message); }
      });
      actions.append(remove);
    }
  }

  details.append(heading, meta, status, editor, actions);
  card.append(image, details);
  return card;
}

async function loadPhotos() {
  const list = $("photo-list");
  list.replaceChildren(document.createTextNode("Chargement…"));
  try {
    const data = await api("/api/admin/photos");
    list.replaceChildren();
    if (!data.photos.length) {
      list.textContent = "Aucune photo enregistrée.";
      return;
    }
    for (const photo of data.photos) list.append(renderPhoto(photo));
  } catch (error) {
    list.textContent = error.message;
  }
}

async function loadAdmins() {
  if (!["developer", "admin"].includes(currentRole)) return;
  const list = $("admin-list");
  try {
    const data = await api("/api/admin/admins");
    list.replaceChildren();
    for (const admin of data.admins) {
      const card = document.createElement("div");
      card.className = "admin-card";
      const details = document.createElement("div");
      const title = document.createElement("h3");
      title.textContent = admin.deleted ? "Compte supprimé" : admin.email;
      const meta = document.createElement("p");
      meta.textContent = admin.deleted
        ? "Administrateur · Supprimé (historique conservé)"
        : `${admin.role === "developer" ? "Développeur" : "Administrateur"} · ${admin.active ? "Actif" : "Désactivé"}`;
      details.append(title, meta);
      card.append(details);
      if (currentRole === "developer" && admin.role === "admin" && !admin.deleted) {
        if (admin.active) {
          const resetWrap = document.createElement("div");
          resetWrap.className = "actions";
          const resetInput = document.createElement("input");
          resetInput.type = "password";
          resetInput.minLength = 12;
          resetInput.maxLength = 256;
          resetInput.autocomplete = "new-password";
          resetInput.placeholder = "Nouveau mot de passe (12 caractères min.)";
          resetInput.setAttribute("aria-label", "Nouveau mot de passe pour " + admin.email);
          const resetButton = document.createElement("button");
          resetButton.type = "button";
          resetButton.textContent = "Réinitialiser le mot de passe";
          resetButton.addEventListener("click", async () => {
            if (resetInput.value.length < 12 || resetInput.value.length > 256) {
              message("admin-message", "Le nouveau mot de passe doit contenir entre 12 et 256 caractères.", "error");
              return;
            }
            if (!confirm("Réinitialiser le mot de passe de " + admin.email + " et révoquer toutes ses sessions ?")) return;
            resetButton.disabled = true;
            try {
              await api(`/api/admin/admins/${encodeURIComponent(admin.id)}/password`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ new_password: resetInput.value })
              });
              resetInput.value = "";
              message("admin-message", "Mot de passe réinitialisé et sessions révoquées. Communiquez le nouveau mot de passe par un canal privé.", "success");
              await loadAdmins();
            } catch (error) {
              message("admin-message", error.message, "error");
              resetButton.disabled = false;
            }
          });
          resetWrap.append(resetInput, resetButton);
          const revoke = document.createElement("button");
          revoke.type = "button";
          revoke.className = "secondary";
          revoke.textContent = "Révoquer toutes les sessions";
          revoke.addEventListener("click", async () => {
            if (!confirm("Déconnecter immédiatement toutes les sessions de " + admin.email + " ?")) return;
            try {
              const result = await api(`/api/admin/admins/${encodeURIComponent(admin.id)}/sessions`, { method: "DELETE" });
              message("admin-message", result.revoked_count + " session(s) révoquée(s).", "success");
            } catch (error) { message("admin-message", error.message, "error"); }
          });
          resetWrap.append(revoke);
          card.append(resetWrap);
        }
        if (admin.active) {
          const disable = document.createElement("button");
          disable.className = "danger";
          disable.textContent = "Désactiver";
          disable.addEventListener("click", async () => {
            if (!confirm("Désactiver " + admin.email + " et révoquer toutes ses sessions ?")) return;
            try { await api(`/api/admin/admins/${encodeURIComponent(admin.id)}`, { method: "DELETE" }); await loadAdmins(); }
            catch (error) { message("admin-message", error.message, "error"); }
          });
          card.append(disable);
        }
        const removeAccount = document.createElement("button");
        removeAccount.className = "danger";
        removeAccount.textContent = "Supprimer définitivement le compte";
        removeAccount.addEventListener("click", async () => {
          if (!confirm("Supprimer l’accès de " + admin.email + " ? Son e-mail et ses identifiants seront effacés, ses sessions révoquées. Les références historiques et le journal d’audit seront conservés. Cette action est irréversible.")) return;
          try {
            await api("/api/admin/admins/" + encodeURIComponent(admin.id) + "/permanent", { method: "DELETE" });
            message("admin-message", "Compte supprimé : accès et identifiants effacés, historique conservé.", "success");
            await loadAdmins();
          } catch (error) { message("admin-message", error.message, "error"); }
        });
        card.append(removeAccount);
      }
      list.append(card);
    }
  } catch (error) {
    message("admin-message", error.message, "error");
  }
}

$("admin-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  message("admin-message", "Création du compte…");
  try {
    await api("/api/admin/admins", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: $("admin-email").value, password: $("admin-password").value })
    });
    $("admin-email").value = ""; $("admin-password").value = "";
    message("admin-message", "Compte créé. Communiquez le mot de passe initial à son titulaire par un canal privé ; il pourra ensuite le modifier.", "success");
    await loadAdmins();
  } catch (error) {
    message("admin-message", error.message, "error");
  }
});

$("refresh").addEventListener("click", loadPhotos);

async function start() {
  try {
    const session = await api("/api/admin/session");
    currentRole = session.role;
    $("auth-panel").hidden = true;
    $("workspace").hidden = false;
    $("session").textContent = "Connecté : " + session.email + " · " + (session.role === "developer" ? "Développeur" : "Administrateur");
    if (["developer", "admin"].includes(currentRole)) {
      $("admin-management").hidden = false;
      await loadAdmins();
    }
    await loadPhotos();
  } catch (error) {
    $("workspace").hidden = true;
    $("auth-panel").hidden = false;
    try {
      const state = await api("/api/auth/status");
      $("setup-help").hidden = !state.setup_required;
      $("login-form").hidden = state.setup_required;
      $("auth-status").textContent = state.setup_required ? "Aucun compte développeur : créez le premier compte développeur dans D1." : "Connectez-vous avec votre adresse e-mail et votre mot de passe.";
    } catch (statusError) { $("auth-status").textContent = statusError.message; }
  }
}

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  message("auth-message", "Connexion…");
  try {
    await api("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: $("login-email").value, password: $("login-password").value }) });
    $("login-password").value = "";
    await start();
  } catch (error) { message("auth-message", error.message, "error"); }
});

$("logout").addEventListener("click", async () => {
  try { await api("/api/auth/logout", { method: "POST" }); } finally { currentRole = null; location.reload(); }
});

$("password-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  message("password-message", "Modification…");
  try {
    await api("/api/admin/password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ current_password: $("current-password").value, new_password: $("new-password").value }) });
    message("password-message", "Mot de passe modifié. Reconnectez-vous.", "success");
    location.reload();
  } catch (error) { message("password-message", error.message, "error"); }
});
start();
