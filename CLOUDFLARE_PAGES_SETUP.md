# Configuration Cloudflare Pages — FSF Burundi

Ce dépôt prépare le build, mais ne crée pas automatiquement les ressources du compte Cloudflare.

## Projet Pages

Dans Cloudflare Dashboard :

1. Créer un projet **Pages** connecté au dépôt `UrbanBryant/FSF`.
2. Sélectionner la branche de production après validation du PR.
3. Build command : `npm run build`.
4. Build output directory : `dist`.
5. Laisser le répertoire racine vide (racine du dépôt).
6. Vérifier d'abord un déploiement Preview, puis le déploiement de production.

Le nom `fsf-burundi` et l'URL `fsf-burundi.pages.dev` sont des objectifs souhaités, pas des ressources dont l'existence ou la disponibilité est présumée.

## Configuration à ne pas confondre

Le fichier historique `wrangler.jsonc` est conservé. Ne pas lancer `wrangler pages download config` sur ce fichier : la commande peut l'écraser. Pour cette première livraison, les paramètres de build Pages sont saisis dans le tableau de bord.

## Ressources futures

Avant de livrer l'administration photo :

- Créer une base D1 distincte pour les métadonnées et les rôles.
- Créer un bucket R2 privé pour les originaux et dérivés d'images.
- Configurer Cloudflare Access pour la route d'administration et les API d'écriture.
- Autoriser un administrateur principal et au maximum trois administrateurs techniques, avec vérification de rôle côté serveur.
- Définir les identifiants des bindings D1/R2 dans l'environnement Pages sans les inscrire dans les fichiers publics.
- Ajouter les migrations SQL et les fonctions API dans un PR distinct, après validation de l'architecture et des identifiants des ressources.
- Tester la publication et la suppression avec une photo non identifiable, puis vérifier la galerie et la suppression effective du fichier R2.

Ne jamais publier la page d'administration avant que le contrôle d'accès soit actif et testé.
