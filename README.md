# Fraternité sans Frontières Burundi

Site public de la **Fraternité sans Frontières Burundi**.

Le projet utilise HTML, CSS et JavaScript natifs. Le site public est généré en français, anglais et portugais pour un déploiement Cloudflare Pages.

## Construire et vérifier localement

Prérequis : Node.js 20 ou supérieur.

```sh
npm test
```

La commande génère 21 pages statiques dans `dist/` (7 pages × 3 langues), puis vérifie les chemins, les métadonnées de langue, le nom institutionnel officiel dans les trois langues, la redirection par défaut et l'absence d'une page d'administration publique.

## Pages publiques

- Accueil : `/fr/`, `/en/`, `/pt/`
- Projet au Burundi : `/fr/projet/`, `/en/projet/`, `/pt/projet/`
- Activités : `/fr/activites/`, `/en/activites/`, `/pt/activites/`
- Galerie : `/fr/galerie/`, `/en/galerie/`, `/pt/galerie/`
- À propos : `/fr/a-propos/`, `/en/a-propos/`, `/pt/a-propos/`
- Soutenir : `/fr/soutenir/`, `/en/soutenir/`, `/pt/soutenir/`
- Contact : `/fr/contact/`, `/en/contact/`, `/pt/contact/`

Le répertoire de sortie Cloudflare Pages est `dist`. Pour le projet Pages, utiliser la commande de build `npm run build` et le répertoire de sortie `dist`.

## Migration Cloudflare

- Le fichier `wrangler.jsonc` existant est conservé sans modification dans cette première étape : il appartient à la configuration historique du Worker.
- Le nouveau site Pages est construit séparément dans `dist/`; les sources, scripts et fichiers de configuration ne sont donc pas publiés comme fichiers statiques.
- Le Worker historique doit rester actif jusqu'à la validation du nouveau site Pages.
- Le projet Pages, le sous-domaine `pages.dev`, les liaisons D1/R2 et les règles Cloudflare Access doivent être configurés et vérifiés dans le tableau de bord avant toute bascule.
- Aucun identifiant de base de données, identifiant R2, secret, adresse privée ou jeton n'est stocké dans le dépôt.
- L'administration et l'API photo ne sont pas incluses dans le build public de cette étape. Elles seront ajoutées dans une étape distincte après configuration et validation de Cloudflare Access, D1 et R2.

## Protection des enfants et de leur vie privée

Aucune photo identifiable ne doit être publiée sans le consentement préalable requis du responsable légal ou de l'encadreur autorisé. Ne pas publier de noms complets, d'adresses précises, de données médicales ou d'autres informations personnelles sensibles. Les images de la galerie devront être vérifiées et autorisées avant publication.

Le numéro de téléphone et le WhatsApp ne sont pas affichés tant qu'ils ne sont pas confirmés officiellement. La page Contact reprend les deux adresses des pôles au Burundi publiées sur le site officiel de la FSF et recommande de confirmer le lieu de rendez-vous avant tout déplacement.

## Vérifications éditoriales

Le contenu utilise la formulation « plus de 300 enfants ». Les chiffres plus précis, les coordonnées et les descriptions des programmes internationaux doivent être confirmés par l'équipe.
