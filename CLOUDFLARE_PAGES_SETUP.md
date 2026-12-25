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

## Administration photo — Plan B sans carte bancaire

L'administration utilise Pages Functions + D1, sans Cloudflare Access / Zero Trust ni R2 pour cette première version.

- Créer une base D1 gratuite et lier le projet Pages avec un binding nommé exactement `DB`.
- Appliquer `migrations/0001_initial.sql` uniquement sur une base neuve. Si l'ancien schéma PR2 a déjà été appliqué, ne pas exécuter ce fichier par-dessus.
- Définir `AUTH_RATE_LIMIT_PEPPER` comme variable secrète Pages (au moins 32 caractères aléatoires), sans l'inscrire dans Git.
- Deux rôles seulement : `developer` et `admin`.
- Le premier compte `developer` est créé manuellement dans D1 via les trois fichiers sources `site/admin/hash-generator.html`, `hash-generator.js` et `admin.css`, téléchargés dans le même dossier depuis le dépôt puis ouverts localement. Le générateur n'est pas inclus dans le build public ; PBKDF2 est calculé localement et le mot de passe n'est pas envoyé au serveur.
- Les développeurs et administrateurs peuvent créer des comptes administrateurs. Seul un développeur peut les désactiver.
- Les administrateurs peuvent gérer les photos et retirer une publication ; le fichier et le brouillon sont conservés pour vérification développeur. Seul le développeur peut supprimer définitivement ou republier un brouillon marqué pour vérification.
- Les sessions sont stockées sous forme de hash en D1 et transmises par cookie HttpOnly, Secure, SameSite=Strict avec expiration de 12 heures.
- Les photos sont temporairement conservées en BLOB D1. Aucun binding R2/PHOTOS n'est requis.
- Cloudflare Access / Zero Trust et R2 pourront être ajoutés ultérieurement comme améliorations, sans remplacer l'authentification ni les rôles D1.

D1 Free a des limites de stockage et de lecture/écriture ; le stockage BLOB est provisoire pour une petite galerie. Vérifier les quotas avant toute publication de volume important. Le pipeline de traitement côté serveur des originaux photo et les tests réels sur téléphone restent des prérequis distincts avant la production.

## Limites

Ce dépôt ne modifie pas le tableau de bord Cloudflare. Il ne crée pas automatiquement les ressources Pages, D1, R2 ou Access, ne désactive pas un Worker déjà déployé et ne prétend pas que ces opérations ont déjà été réalisées.
