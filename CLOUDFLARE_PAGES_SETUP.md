# Configuration Cloudflare Pages — FSF Burundi

## Cible unique : Cloudflare Pages

Le site public FSF Burundi utilise Cloudflare Pages uniquement. Le Worker historique fsf-burundi est abandonné : il ne doit plus être utilisé comme hébergement, solution de secours ou cible de déploiement du site.

Dans Cloudflare Dashboard, le projet Pages connecté au dépôt doit utiliser :

- Root directory : champ vide (racine du dépôt).
- Build command : npm run build.
- Build output directory : dist.
- Production branch : main, après fusion des PR validées.

Le build génère 21 pages statiques (7 rubriques × 3 langues) dans dist/. Il copie aussi les fichiers de connexion et d'administration nécessaires ; l'espace /admin/ et les routes /api/admin/* sont protégés côté serveur par les sessions FSF.

## État de migration et ordre

1. Vérifier les PR de migration et leurs contrôles automatisés.
2. Fusionner chaque PR après validation par le propriétaire.
3. Vérifier que main contient package.json, scripts/build.mjs, scripts/verify-build.mjs et les dossiers site/ et functions/.
4. Dans Pages, conserver les paramètres ci-dessus et lancer un déploiement de production depuis main.
5. Tester les 21 routes, les trois langues, les liens, les images et l'affichage sur téléphone et ordinateur.

Une Preview réussie d'une branche de PR ne signifie pas que la production main a déjà été migrée.

## Abandon du Worker historique

- Ne pas conserver le Worker comme solution de secours.
- Ne pas configurer Workers Builds pour ce dépôt.
- Ne pas utiliser Wrangler pour déployer le site.
- Le fichier historique wrangler.jsonc et les anciens fichiers de site liés à ce déploiement sont retirés de la branche de migration.
- La suppression ou la désactivation d'un Worker déjà déployé doit être effectuée dans le tableau de bord Cloudflare. GitHub ne peut pas garantir cette opération et retirer les fichiers du dépôt ne désactive pas automatiquement un service déjà publié.
- Après la fusion, vérifier dans Cloudflare que le service fsf-burundi est bien arrêté/supprimé et que le projet Pages est le seul hébergement public utilisé.

## Administration photo — architecture actuelle

L'administration ne dépend pas de Cloudflare Access / Zero Trust ni de R2.

- Créer une base D1 et configurer le seul binding Pages nommé DB.
- Appliquer migrations/0001_initial.sql puis migrations/0002_auth_sessions_and_d1_photo_blobs.sql.
- Ne pas créer de binding PHOTOS ni d'application Access pour cette architecture.
- Définir temporairement FSF_BOOTSTRAP_TOKEN comme secret Cloudflare Pages, initialiser le Développeur via /admin/bootstrap.html, puis retirer ce secret.
- Les codes d'accès aléatoires et les jetons de session sont stockés sous forme d'empreintes dans D1. Les cookies de session sont Secure, HttpOnly, SameSite=Strict.
- Les photos JPEG optimisées sont stockées comme BLOB privés dans D1. L'API galerie publique ne sert que les photos publiées, avec consentement confirmé et hors de l'espace privé du Développeur.
- Deux rôles sont utilisés : Développeur et Administrateur. Les Administrateurs peuvent gérer les photos et les comptes, mais seul le Développeur peut désactiver un Administrateur ou supprimer définitivement une photo.
- Une suppression par un Administrateur préserve le brouillon pour revue par le Développeur.

Les instructions opérationnelles complètes figurent dans docs/PHOTO_ADMIN_DEPLOYMENT.md et docs/D1_PHOTO_ADMIN.md.

## Limites à vérifier avant production

La limite D1 d'un BLOB/ligne est de 2 Mo ; les fichiers FSF restent strictement sous 500 Ko. Cette solution convient à une galerie de taille modérée. Sur le forfait Cloudflare utilisé, mesurer également le temps CPU des fonctions Pages pendant le décodage/réencodage WASM de photos réelles.

Aucun test local ou CI ne remplace la recette réelle en Preview, notamment avec un téléphone Android, les orientations EXIF 6 et 8 et un original de plus de 4 Mo.

## Confidentialité du dépôt et transfert futur

Après développement final et validation, le dépôt pourra être rendu privé puis transféré au compte ou à l'organisation GitHub officielle de la Fraternité.

Rendre le dépôt privé ne rend pas le site Pages privé : le site public reste accessible sur son domaine. La procédure de transfert doit utiliser la fonction GitHub de transfert de dépôt ; ne pas supprimer l'ancien dépôt avant d'avoir vérifié que le transfert, l'accès Cloudflare Pages, la branche de production, le secret temporaire retiré et le binding D1 sont opérationnels.

## Limites d'automatisation

Ce dépôt ne modifie pas le tableau de bord Cloudflare. Il ne crée pas automatiquement les ressources Pages ou D1, ne supprime pas un Worker déjà déployé, ne configure pas le secret FSF_BOOTSTRAP_TOKEN et ne prétend pas que ces opérations ont déjà été réalisées.
