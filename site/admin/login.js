const form = document.getElementById("login-form");
const message = document.getElementById("login-message");
const button = document.getElementById("login-button");

function safeNext() {
  const requested = new URLSearchParams(location.search).get("next") || "/admin/";
  if (!requested.startsWith("/admin/") || requested.startsWith("//") || requested.includes("\\")) return "/admin/";
  if (requested === "/admin/login.html" || requested === "/admin/bootstrap.html") return "/admin/";
  return requested;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  button.disabled = true;
  message.className = "message";
  message.textContent = "Vérification des identifiants…";
  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: document.getElementById("email").value,
        access_key: document.getElementById("access-key").value
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Connexion refusée.");
    location.replace(safeNext());
  } catch (error) {
    message.className = "message error";
    message.textContent = error.message || "Connexion impossible.";
    button.disabled = false;
  }
});
