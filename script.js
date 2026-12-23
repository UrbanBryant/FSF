// Fraternité sans Frontières Burundi - script.js

document.addEventListener("DOMContentLoaded", function () {

  // 1. Année automatique dans le footer
  const year = document.getElementById("year");
  if (year) {
    year.textContent = new Date().getFullYear();
  }

  // 2. Cliquer sur le logo = retour en haut de la page
  const logo = document.querySelector(".logo");
  if (logo) {
    logo.style.cursor = "pointer";
    logo.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  // 3. Lien de la page actuelle en gras / en couleur
  const pageActuelle = window.location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll("nav a").forEach(function (lien) {
    if (lien.getAttribute("href") === pageActuelle) {
      lien.style.color = "#e91e63";
    }
  });

});

// 4. Formulaire de contact vers WhatsApp
function envoyerWhatsApp(event) {
  event.preventDefault();

  const nom = document.getElementById("nom").value;
  const message = document.getElementById("message").value;

  // TODO: Remplace par le vrai numéro WhatsApp, sans + et sans espaces
  // Exemple Burundi : 2576XXXXXXX
  const numero = "257XXXXXXXX";

  const texte = "Bonjour Fraternité sans Frontières Burundi, je suis " + nom + ". " + message;
  window.open("https://wa.me/" + numero + "?text=" + encodeURIComponent(texte), "_blank");
}
