# Configuration Cloudflare Pages — FSF Burundi

Ce dépôt prépare le build, mais ne crée pas automatiquement les ressources du compte Cloudflare.

## Projet Pages

Dans Cloudflare Dashboard :

1. Créer un projet **Pages** connecté au dépôt `UrbanBryant/FSF`.
2. Sélectionner la branche de production après validation du PR.
3. Build command : `npm run build`.
4. Build output directory : `dist`.
5. Laisser le répertoire racine vide (racine du dépôt).
6. Vérifier d'abord un déploiement Preview, puis le déploiement de production. Le build actuel génère 21 pages publiques (7 rubriques × 3 langues).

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

## Séparation du Worker historique et de Pages

Le Worker historique `fsf-burundi` et le projet Pages sont deux déploiements distincts, même s'ils utilisent le même dépôt GitHub.

Pendant la migration :

- Conserver le Worker historique comme solution de secours jusqu'à la validation complète du site Pages, de la galerie, de l'administration, des contrôles d'accès et des tests sur téléphone et ordinateur.
- Dans la configuration **Workers Builds** du Worker historique, conserver `main` comme branche de production et désactiver ou exclure les déploiements automatiques issus des branches de fonctionnalité et des pull requests. Les options exactes dépendent de l'écran Cloudflare disponible dans le compte.
- Ne pas relier le projet Pages comme un second Worker et ne pas utiliser le fichier `wrangler.jsonc` pour configurer le build Pages.
- Le projet Pages doit être relié séparément à `UrbanBryant/FSF`. Ses previews servent à vérifier les PR et sa branche de production sera choisie après validation.
- Après tout changement de configuration, vérifier dans GitHub que le contrôle **Workers Builds** du Worker n'échoue plus sur les PR/branches de développement, et vérifier séparément le résultat du déploiement Pages.

### Conditions préalables avant de retirer le Worker

Le Worker historique ne doit être supprimé qu'après :

1. vérification effective des 15 routes dans le déploiement Pages Preview puis Production ;
2. contrôle visuel sur téléphone et ordinateur, y compris les trois langues ;
3. validation de la galerie et du flux d'administration photo ;
4. tests des protections Cloudflare Access, des rôles côté serveur et du stockage privé ;
5. confirmation explicite du propriétaire du projet.

Ce dépôt ne modifie pas le tableau de bord Cloudflare. Les réglages ci-dessus doivent être faits et vérifiés dans le compte Cloudflare ; ce document ne prétend pas qu'ils ont déjà été appliqués.
