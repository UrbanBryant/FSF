# Fraternité sans Frontières Burundi

Site public de la **Fraternité sans Frontières Burundi**.

Le site public utilise HTML, CSS et JavaScript natifs. Il est généré en français, anglais et portugais pour un déploiement **Cloudflare Pages uniquement**.

## Construire et vérifier localement

Prérequis : Node.js 20 ou supérieur.

```sh
npm test
```

La commande génère 21 pages statiques dans `dist/` (7 pages × 3 langues), puis vérifie les chemins, les métadonnées de langue, le nom institutionnel officiel dans les trois langues, les adresses de contact, la redirection par défaut, la page de connexion et le générateur PBKDF2 `noindex` qui calcule exclusivement dans le navigateur.

## Configuration Cloudflare Pages

Le projet Pages doit utiliser :
- Répertoire racine : racine du dépôt (champ laissé vide).
- Build command : `npm run build`.
- Build output directory : `dist`.

Pages publie uniquement le contenu généré dans `dist/`. Les sources et scripts à la racine ne sont pas le site à publier.

## Architecture et périmètre

- Cloudflare Pages est l'unique cible d'hébergement du site public.
- Le Worker historique `fsf-burundi` est abandonné pour ce projet et ne fait plus partie de l'architecture cible.
- Aucune configuration Wrangler/Workers n'est conservée dans cette branche.
- Le dépôt GitHub reste la source du code et de l'historique ; il n'est pas nécessaire de maintenir un Worker comme sauvegarde du code.
- Le déploiement ou la suppression effective d'un service Worker déjà existant se gère dans le tableau de bord Cloudflare. Une modification du dépôt ne peut pas, à elle seule, arrêter ou supprimer un Worker déjà déployé.
- L'administration photo et son API sont fournies par des Pages Functions séparées du build statique public. La version Plan B utilise D1 et l'authentification locale par rôles ; Cloudflare Access / Zero Trust et R2 ne sont pas requis pour son démarrage. Voir `docs/PHOTO_ADMIN_DEPLOYMENT.md` pour la configuration, les limites et les vérifications restant à effectuer.

Aucun identifiant de base de données, identifiant R2, secret, adresse privée ou jeton ne doit être stocké dans les fichiers publics.

## Protection des enfants et de leur vie privée

Aucune photo identifiable ne doit être publiée sans le consentement préalable requis du responsable légal ou de l'encadreur autorisé. Ne pas publier de noms complets, d'adresses précises, de données médicales ou d'autres informations personnelles sensibles. Les images de la galerie devront être vérifiées et autorisées avant publication.

Le numéro de téléphone et le WhatsApp ne sont pas affichés tant qu'ils ne sont pas confirmés officiellement. La page Contact reprend les deux adresses des pôles au Burundi et recommande de confirmer le lieu de rendez-vous avant tout déplacement.

## Vérifications éditoriales

Le contenu utilise la formulation « plus de 300 enfants ». Les chiffres plus précis, les coordonnées et les descriptions des programmes internationaux doivent être confirmés par l'équipe.
