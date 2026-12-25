const $ = (id) => document.getElementById(id);
let processedBlob = null;
let previewUrl = null;
let currentRole = null;
let currentAdminId = null;
let currentKey = "";

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
    ...options
  });
  const type = response.headers.get("content-type") || "";
  const data = type.includes("application/json") ? await response.json() : {};
  if (!response.ok) throw new Error(data.error || "Une erreur est survenue.");
  return data;
}

function message(id, text, kind = "") {
  const element = $(id);
  element.textContent = text;
  element.className = "message " + kind;
}

function roleLabel(role) {
  return role === "primary_admin" ? "Développeur" : "Administrateur";
}

function formatBytes(bytes) {
  return bytes < 1024 * 1024 ? Math.round(bytes / 1024) + " Ko" : (bytes / 1024 / 1024).toFixed(2) + " Mo";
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
  return new Promise((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error("La conversion de l'image a échoué.")),
    "image/jpeg",
    quality
  ));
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
    const maxPixelScale = Math.sqrt(12000000 / (bitmap.width * bitmap.height));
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
    $("photo-meta").textContent = "Photo prête : " + result.width + " × " + result.height + " px · " + formatBytes(processedBlob.size);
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
    message("upload-message", "Photo enregistrée comme brouillon dans la base privée. Elle n'est pas encore visible sur le site.", "success");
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

function showAccessKey(key, warning) {
  currentKey = key || "";
  $("admin-key").textContent = currentKey;
  $("admin-key-warning").textContent = warning || "Conservez ce code hors du dépôt Git. Il ne sera plus affiché après fermeture de cette page.";
  $("admin-key-result").hidden = !currentKey;
  if (currentKey) $("admin-key-result").scrollIntoView({ behavior: "smooth", block: "center" });
}

$("copy-admin-key").addEventListener("click", async () => {
  if (!currentKey) return;
  try {
    await navigator.clipboard.writeText(currentKey);
    $("copy-admin-key").textContent = "Code copié";
  } catch {
    $("copy-admin-key").textContent = "Sélectionnez le code pour le copier";
  }
});

function renderPhoto(photo) {
  const card = document.createElement("article");
  card.className = "photo-card";
  const image = document.createElement("img");
  image.src = "/api/admin/photos/" + encodeURIComponent(photo.id);
  image.alt = photo.alt_text || "Aperçu de la photo";
  const details = document.createElement("div");
  const heading = document.createElement("h3");
  heading.textContent = photo.caption || "Photo sans légende";
  const meta = document.createElement("p");
  meta.textContent = photo.width_px + " × " + photo.height_px + " px · " + formatBytes(photo.file_size_bytes);
  const status = document.createElement("p");
  status.className = "status";
  status.textContent = photo.status === "published" ? "Publiée" : "Brouillon";
  if (photo.developer_only === 1) {
    const review = document.createElement("p");
    review.className = "review-status";
    review.textContent = "Retirée par un administrateur — revue développeur requise";
    details.append(review);
  }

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
      await api("/api/admin/photos/" + encodeURIComponent(photo.id), {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          caption: captionInput.value,
          alt_text: altInput.value,
          consent_confirmed: consentInput.checked
        })
      });
      await loadPhotos();
    } catch (error) {
      alert(error.message);
    }
  });
  editor.append(summary, editForm);

  const actions = document.createElement("div");
  actions.className = "actions";

  if (photo.status === "draft") {
    const publish = document.createElement("button");
    publish.textContent = "Publier";
    publish.disabled = !(photo.consent_confirmed === 1 && photo.alt_text?.trim());
    publish.addEventListener("click", async () => {
      try {
        await api("/api/admin/photos/" + encodeURIComponent(photo.id) + "/publish", { method: "POST" });
        await loadPhotos();
      } catch (error) {
        alert(error.message);
      }
    });
    actions.append(publish);
  } else if (currentRole === "primary_admin") {
    const unpublish = document.createElement("button");
    unpublish.className = "secondary";
    unpublish.textContent = "Retirer de la galerie";
    unpublish.addEventListener("click", async () => {
      if (!confirm("Retirer cette photo de la galerie et la conserver comme brouillon pour le développeur ?")) return;
      try {
        await api("/api/admin/photos/" + encodeURIComponent(photo.id) + "/unpublish", { method: "POST" });
        await loadPhotos();
      } catch (error) {
        alert(error.message);
      }
    });
    actions.append(unpublish);
  } else {
    const remove = document.createElement("button");
    remove.className = "secondary";
    remove.textContent = "Retirer pour revue développeur";
    remove.addEventListener("click", async () => {
      if (!confirm("Retirer cette photo de la galerie ? Elle sera conservée dans l'espace du développeur.")) return;
      try {
        await api("/api/admin/photos/" + encodeURIComponent(photo.id), { method: "DELETE" });
        await loadPhotos();
      } catch (error) {
        alert(error.message);
      }
    });
    actions.append(remove);
  }

  if (currentRole === "primary_admin") {
    const removePermanently = document.createElement("button");
    removePermanently.className = "danger";
    removePermanently.textContent = "Supprimer définitivement";
    removePermanently.addEventListener("click", async () => {
      if (!confirm("Supprimer définitivement cette photo et son fichier de la base D1 ? Cette action ne peut pas être annulée depuis l'administration.")) return;
      try {
        await api("/api/admin/photos/" + encodeURIComponent(photo.id), { method: "DELETE" });
        await loadPhotos();
      } catch (error) {
        alert(error.message);
      }
    });
    actions.append(removePermanently);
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
  if (!currentRole) return;
  const list = $("admin-list");
  try {
    const data = await api("/api/admin/admins");
    list.replaceChildren();
    for (const admin of data.admins) {
      const card = document.createElement("div");
      card.className = "admin-card";
      const details = document.createElement("div");
      const title = document.createElement("h3");
      title.textContent = admin.email;
      const meta = document.createElement("p");
      meta.textContent = roleLabel(admin.role) + " · " + (admin.active ? "Actif" : "Désactivé");
      details.append(title, meta);
      card.append(details);

      if (admin.role === "technical_admin" && admin.active) {
        const rotate = document.createElement("button");
        rotate.className = "secondary";
        rotate.textContent = admin.id === currentAdminId ? "Renouveler mon code" : "Renouveler le code";
        rotate.addEventListener("click", async () => {
          if (!confirm((admin.id === currentAdminId ? "Renouveler votre code" : "Renouveler le code de " + admin.email) + " ? Son ancien code cessera immédiatement de fonctionner.")) return;
          try {
            const result = await api("/api/admin/admins/" + encodeURIComponent(admin.id), { method: "POST" });
            showAccessKey(result.access_key, result.warning);
            message("admin-message", admin.id === currentAdminId ? "Votre nouveau code est prêt. Copiez-le et conservez-le dans un gestionnaire de mots de passe." : "Nouveau code créé. Transmettez-le à la personne par un canal privé.", "success");
          } catch (error) {
            message("admin-message", error.message, "error");
          }
        });
        card.append(rotate);
      }

      if (currentRole === "primary_admin" && admin.role === "technical_admin" && admin.active) {
        const disable = document.createElement("button");
        disable.className = "danger";
        disable.textContent = "Désactiver";
        disable.addEventListener("click", async () => {
          if (!confirm("Désactiver le compte de " + admin.email + " ? Toutes ses sessions seront révoquées.")) return;
          try {
            await api("/api/admin/admins/" + encodeURIComponent(admin.id), { method: "DELETE" });
            await loadAdmins();
          } catch (error) {
            message("admin-message", error.message, "error");
          }
        });
        card.append(disable);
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
    const result = await api("/api/admin/admins", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: $("admin-email").value })
    });
    $("admin-email").value = "";
    showAccessKey(result.access_key, result.warning);
    message("admin-message", "Compte créé. Copiez le code d'accès avant de quitter cette page.", "success");
    await loadAdmins();
  } catch (error) {
    message("admin-message", error.message, "error");
  }
});

$("refresh").addEventListener("click", loadPhotos);
$("logout").addEventListener("click", async () => {
  try { await api("/api/auth/logout", { method: "POST" }); } catch {}
  location.replace("/admin/login.html");
});

async function start() {
  try {
    const session = await api("/api/admin/session");
    currentRole = session.role;
    $("session").textContent = "Connecté : " + session.email + " · " + roleLabel(session.role);
    currentAdminId = session.id;
    $("admin-management").hidden = false;
    await loadAdmins();
    await loadPhotos();
  } catch (error) {
    $("session").textContent = error.message;
    $("photo-list").textContent = "L'espace administrateur n'est pas accessible.";
    $("save-photo").disabled = true;
  }
}
start();
