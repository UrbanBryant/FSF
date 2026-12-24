# Configuration Cloudflare Pages — FSF Burundi

## Cible unique : Cloudflare Pages

Le site public FSF Burundi est désormais destiné à **Cloudflare Pages uniquement**. Le Worker historique `fsf-burundi` est abandonné : il ne doit plus être utilisé comme hébergement, solution de secours ou cible de déploiement du site.

Dans Cloudflare Dashboard, le projet Pages connecté à `UrbanBryant/FSF` doit utiliser :

- **Root directory** : laisser vide (racine du dépôt).
- **Build command** : `npm run build`.
- **Build output directory** : `dist`.
- **Production branch** : `main`, après fusion de la PR de migration.

Le build génère 21 pages statiques (7 rubriques × 3 langues) dans `dist/`. Les fichiers HTML/CSS/JS sources à la racine ne doivent pas être publiés directement.

## État de migration et ordre

1. Vérifier la PR de migration et ses contrôles automatisés.
2. Fusionner la PR après validation par le propriétaire.
3. Vérifier que `main` contient `package.json`, `scripts/build.mjs`, `scripts/verify-build.mjs` et le dossier `site/`.
4. Dans Pages, conserver les paramètres ci-dessus et lancer un déploiement de production depuis `main`.
5. Tester les 21 routes, les trois langues, les liens, les images et l'affichage sur téléphone et ordinateur.

Une Preview réussie d'une branche de PR ne signifie pas que la production `main` a déjà été migrée.

## Abandon du Worker historique

- Ne pas conserver le Worker comme solution de secours.
- Ne pas configurer Workers Builds pour ce dépôt.
- Ne pas utiliser Wrangler pour déployer le site.
- Le fichier historique `wrangler.jsonc` et les anciens fichiers de site liés à ce déploiement sont retirés de la branche de migration.
- La suppression ou la désactivation d'un Worker déjà déployé doit être effectuée dans le tableau de bord Cloudflare. GitHub ne peut pas garantir cette opération et retirer les fichiers du dépôt ne désactive pas automatiquement un service déjà publié.
- Après la fusion, vérifier dans Cloudflare que le service `fsf-burundi` est bien arrêté/supprimé et que le projet Pages est le seul hébergement public utilisé.

## Administration photo — étape distincte

Avant de livrer l'administration photo :

- Créer une base D1 distincte pour les métadonnées et les rôles.
- Créer un bucket R2 privé pour les originaux et dérivés d'images.
- Configurer Cloudflare Access pour la route d'administration et les API d'écriture.
- Autoriser un administrateur principal et au maximum trois administrateurs techniques, avec vérification de rôle côté serveur.
- Définir les identifiants des bindings D1/R2 dans l'environnement approprié sans les inscrire dans les fichiers publics.
- Ajouter les migrations SQL et les fonctions API dans des PR distinctes, après validation de l'architecture et des ressources.
- Tester la publication et la suppression avec une photo non identifiable, puis vérifier la galerie et la suppression effective du fichier R2.

Ne jamais publier la page d'administration avant que le contrôle d'accès soit actif et testé.

## Limites

Ce dépôt ne modifie pas le tableau de bord Cloudflare. Il ne crée pas automatiquement les ressources Pages, D1, R2 ou Access, ne désactive pas un Worker déjà déployé et ne prétend pas que ces opérations ont déjà été réalisées.
