const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const sqlOutput = document.getElementById("sql");
const status = document.getElementById("status");
const copyButton = document.getElementById("copy");

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

document.getElementById("generate").addEventListener("click", async () => {
  sqlOutput.value = "";
  copyButton.disabled = true;
  const email = emailInput.value.trim().toLowerCase();
  const password = passwordInput.value;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    status.textContent = "Adresse e-mail invalide.";
    status.className = "message error";
    return;
  }
  if (password.length < 12 || password.length > 256) {
    status.textContent = "Le mot de passe doit contenir entre 12 et 256 caractères.";
    status.className = "message error";
    return;
  }
  if (!crypto.subtle) {
    status.textContent = "Web Crypto n'est pas disponible. Ouvre cette page via HTTPS.";
    status.className = "message error";
    return;
  }
  try {
    status.textContent = "Calcul PBKDF2 en cours sur cet appareil…";
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 310000 }, key, 256);
    const saltText = base64url(salt);
    const hashText = base64url(new Uint8Array(bits));
    const safeEmail = email.replace(/'/g, "''");
    sqlOutput.value =
      "INSERT INTO admin_users (id, email, role, active, password_salt, password_hash, password_iterations)\n" +
      "VALUES (lower(hex(randomblob(16))), lower(trim('" + safeEmail + "')), 'developer', 1, '" + saltText + "', '" + hashText + "', 310000);";
    passwordInput.value = "";
    copyButton.disabled = false;
    status.textContent = "Commande générée localement. Le mot de passe a été effacé du champ.";
    status.className = "message success";
  } catch {
    status.textContent = "Impossible de générer le hash sur cet appareil.";
    status.className = "message error";
  }
});

copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(sqlOutput.value);
    status.textContent = "Commande copiée. Colle-la dans D1 > Console.";
    status.className = "message success";
  } catch {
    sqlOutput.focus();
    sqlOutput.select();
    status.textContent = "Sélectionne puis copie manuellement la commande SQL.";
    status.className = "message";
  }
});
