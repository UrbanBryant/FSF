const form = document.getElementById("bootstrap-form");
const message = document.getElementById("bootstrap-message");
const button = document.getElementById("bootstrap-button");
const keyResult = document.getElementById("key-result");
let generatedKey = "";

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  button.disabled = true;
  message.className = "message";
  message.textContent = "Initialisation sécurisée…";
  try {
    const response = await fetch("/api/auth/bootstrap", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: document.getElementById("email").value,
        bootstrap_token: document.getElementById("bootstrap-token").value
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Initialisation refusée.");
    generatedKey = data.access_key;
    document.getElementById("access-key-result").textContent = generatedKey;
    keyResult.hidden = false;
    form.hidden = true;
    message.className = "message success";
    message.textContent = data.warning;
  } catch (error) {
    message.className = "message error";
    message.textContent = error.message || "Initialisation impossible.";
    button.disabled = false;
  }
});

document.getElementById("copy-key").addEventListener("click", async () => {
  if (!generatedKey) return;
  try {
    await navigator.clipboard.writeText(generatedKey);
    document.getElementById("copy-key").textContent = "Code copié";
  } catch {
    document.getElementById("copy-key").textContent = "Sélectionnez le code pour le copier";
  }
});
