# Fraternité sans Frontières Burundi

Site public de la **Fraternité sans Frontières Burundi**.

Le site public utilise HTML, CSS et JavaScript natifs. Il est généré en français, anglais et portugais pour un déploiement **Cloudflare Pages uniquement**.

## Construire et vérifier localement

Prérequis : Node.js 20 ou supérieur et Python 3 pour les tests D1.

**Commande :** npm test

La commande génère 21 pages statiques dans dist/ (7 pages × 3 langues), puis vérifie les chemins, les métadonnées de langue, le nom institutionnel officiel dans les trois langues, les adresses de contact, la redirection par défaut, le codec JPEG, les clés et sessions d'authentification, ainsi que les migrations D1.

## Configuration Cloudflare Pages

Le projet Pages doit utiliser :

- Répertoire racine : racine du dépôt (champ laissé vide).
- Build command : npm run build.
- Build output directory : dist.

Pages publie le contenu généré dans dist/. Les sources et scripts à la racine ne sont pas le site à publier.

## Architecture et périmètre

- Cloudflare Pages est l'unique cible d'hébergement du site public.
- Le Worker historique fsf-burundi est abandonné pour ce projet et ne fait plus partie de l'architecture cible.
- Aucune configuration Wrangler/Workers n'est conservée dans cette branche.
- Le dépôt GitHub reste la source du code et de l'historique ; il n'est pas nécessaire de maintenir un Worker comme sauvegarde du code.
- Le déploiement ou la suppression effective d'un service Worker déjà existant se gère dans le tableau de bord Cloudflare. Une modification du dépôt ne peut pas, à elle seule, arrêter ou supprimer un Worker déjà déployé.
- L'espace d'administration est intégré à Pages Functions. Les pages de connexion et d'initialisation restent accessibles pour permettre l'authentification ; le tableau de bord /admin/ et les API d'administration exigent une session D1 valide.
- L'administration ne requiert pas Cloudflare Access / Zero Trust ni de bucket R2.
- Les photos optimisées sont stockées comme BLOB privés dans D1. La galerie publique ne sert que les photos publiées et dont le consentement est confirmé.
- Les deux rôles sont Développeur et Administrateur. Les Administrateurs peuvent gérer les photos et les comptes mais ne peuvent pas désactiver un compte ; seul le Développeur peut le faire.
- Les suppressions de photos effectuées par les Administrateurs préservent le brouillon dans l'espace privé du Développeur.

Aucun code d'accès, secret temporaire, jeton de session, adresse personnelle ou autre donnée sensible ne doit être stocké dans les fichiers Git.

## Protection des enfants et de leur vie privée

Aucune photo identifiable ne doit être publiée sans le consentement préalable requis du responsable légal ou de l'encadreur autorisé. Ne pas publier de noms complets, d'adresses précises, de données médicales ou d'autres informations personnelles sensibles. Les images de la galerie devront être vérifiées et autorisées avant publication.

Le numéro de téléphone et le WhatsApp ne sont pas affichés tant qu'ils ne sont pas confirmés officiellement. La page Contact reprend les deux adresses des pôles au Burundi et recommande de confirmer le lieu de rendez-vous avant tout déplacement.

## Confidentialité future du dépôt

Après développement final et recette, le dépôt pourra être rendu privé et transféré au compte Git officiel de la Fraternité. Le transfert doit être vérifié avant toute suppression de l'accès personnel.

La visibilité privée du dépôt ne rend pas le site Cloudflare Pages privé : le site public reste accessible à son URL. La sécurité du tableau de bord dépend des sessions FSF et des contrôles côté serveur, pas de la visibilité du dépôt.

## Vérifications éditoriales

Le contenu utilise la formulation « plus de 300 enfants ». Les chiffres plus précis, les coordonnées et les descriptions des programmes internationaux doivent être confirmés par l'équipe.
