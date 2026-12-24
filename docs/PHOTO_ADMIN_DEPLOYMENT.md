# Déploiement de l'administration photo — FSF Burundi

## Architecture

L'administration est une partie du projet Cloudflare Pages : pages statiques sous `dist/admin/` et fonctions serveur Pages sous `functions/`. Elle ne nécessite pas de Worker autonome.

- Cloudflare Access protège `/admin/*` et `/api/admin/*`.
- Le middleware Pages vérifie lui-même la signature RS256 du JWT Access, son issuer, son audience, son expiration et l'adresse e-mail.
- D1 autorise uniquement les adresses présentes dans `admin_users` avec `active = 1`.
- Les événements de création/désactivation d'un compte journalisent l'auteur (`actor_id`) et le compte cible (`target_admin_id`).
- R2 reste privé. Aucun domaine public R2 ne doit être activé.
- Les visiteurs publics peuvent uniquement lire les photos publiées par l'intermédiaire de l'API galerie.
- Seul le JPEG optimisé est envoyé et stocké ; le fichier original n'est pas téléversé.

## Paramètres Cloudflare Pages

Conserver les paramètres du site public :

- Root directory : champ vide (racine du dépôt).
- Build command : `npm run build`.
- Build output directory : `dist`.
- Branche de production : `main`, après fusion de la migration Pages.

Le répertoire `functions/` doit rester à la racine du dépôt, à côté de `site/` et `scripts/`. Cloudflare Pages le détecte comme fonctions Pages. Ne pas configurer un service Worker séparé.

## Ressources et bindings

Créer une base D1 et un bucket R2 privé pour la production, puis configurer dans les bindings du projet Pages :

| Type | Nom de binding attendu | Ressource |
|---|---|---|
| D1 database | `DB` | Base FSF photo production |
| R2 bucket | `PHOTOS` | Bucket photo privé FSF production |

Appliquer `migrations/0001_initial.sql` à la base D1 avant d'activer les fonctions.

Pour les déploiements Preview, créer une base D1 et un bucket R2 distincts, puis leur donner les mêmes noms de bindings (`DB`, `PHOTOS`) dans l'environnement Preview. Ne jamais connecter les Preview aux données photographiques de production.

## Variables d'environnement

Configurer les variables suivantes dans Production et Preview séparément :

- `ACCESS_ISSUER` : issuer exact de l'organisation Cloudflare Access, par exemple `https://votre-equipe.cloudflareaccess.com`.
- `ACCESS_AUD` : audience tag de l'application Access qui protège FSF.

Ne placer aucun secret, adresse personnelle ou identifiant de compte dans Git. Les variables sont configurées dans le tableau de bord Cloudflare Pages.

## Cloudflare Access

Créer une application Access de type Self-hosted pour le hostname exact du projet Pages et protéger uniquement les chemins :

- `/admin/*`
- `/api/admin/*`

Ne pas protéger tout le hostname `*.pages.dev` : cela rendrait également le site public inaccessible. Cloudflare Access permet des applications limitées à des chemins précis ; vérifier que le hostname Pages est disponible dans le sélecteur Access avant d'enregistrer l'application. Si l'intégration Pages ne permet pas de sélectionner uniquement ces chemins sur `pages.dev`, ne pas activer une règle couvrant tout le domaine : il faudra d'abord utiliser un hostname personnalisé compatible Access. Les règles Access sont deny-by-default et le chemin le plus spécifique prévaut.

Activer une méthode d'authentification par code à usage unique envoyé par e-mail. L'Access Gateway authentifie l'adresse ; le middleware Pages vérifie ensuite le JWT et D1 vérifie que l'adresse correspond à un compte actif.

L'application Access peut permettre la vérification d'adresse par code e-mail ; cela ne donne pas de droit d'administration à un visiteur. Sans ligne active correspondante dans D1, l'API répond 403.

Vérifier que l'application Access couvre aussi les domaines Preview si l'administration y est activée. À défaut, ne pas activer l'administration dans les Preview.

## Initialisation du compte principal

Après application de la migration, créer le compte principal directement dans l'éditeur SQL D1, en remplaçant l'adresse par l'adresse administrative vérifiée. Ne pas placer cette adresse dans le dépôt :

```sql
INSERT INTO admin_users (id, email, role, active)
VALUES (lower(hex(randomblob(16))), lower(trim('ADRESSE_ADMINISTRATEUR')), 'primary_admin', 1);
```

Le compte principal ne peut pas être désactivé ou rétrogradé par les opérations ordinaires. Conserver une procédure de récupération de compte sécurisée auprès de l'organisation.

Le compte principal peut ensuite créer au maximum trois comptes techniques depuis l'administration. Les comptes techniques peuvent gérer les photos, mais pas les comptes.

## Parcours de traitement des photos

1. L'administrateur choisit un JPEG ou un PNG.
2. Le navigateur corrige l'orientation via le décodage image, réduit la largeur à 1 200 px maximum et la surface à 12 mégapixels sans agrandissement, puis convertit en JPEG.
3. L'interface affiche l'aperçu, les dimensions et le poids.
4. Si le résultat n'est pas strictement inférieur à 500 000 octets, le traitement est recommencé avec une qualité/dimension plus faible. En cas d'échec, l'envoi est bloqué.
5. Le serveur limite la taille du formulaire et vérifie les marqueurs JPEG, les dimensions (largeur maximale 1 200 px et surface maximale 12 mégapixels), le poids et l'absence de métadonnées EXIF détectées. Cette première validation structurelle ne constitue pas un décodage/réencodage complet de l'image côté serveur.
6. Le serveur stocke le JPEG traité dans R2 privé et crée une ligne D1 en brouillon.
7. La publication exige la confirmation des autorisations nécessaires et un texte alternatif descriptif.
8. Une photo publiée peut être retirée de la galerie ; cette action remet son statut en brouillon, efface la date de publication et réinitialise la confirmation de consentement afin d'exiger une nouvelle validation.
9. L'API publique ne sert que les lignes publiées et confirmées ; les réponses galerie sont configurées sans cache pour permettre le retrait immédiat.

HEIC/HEIF est volontairement refusé dans cette première version tant qu'une bibliothèque fiable n'a pas été intégrée et testée sur de vrais appareils. Le navigateur ne transmet jamais le fichier original en secours.

## Limite de validation image à lever avant production

Le contrôle serveur actuel lit la structure JPEG et ses dimensions, mais ne décode pas puis ne réencode pas entièrement les pixels. Il ne faut donc pas présenter cette version comme une validation complète de fichiers malformés. Avant d'autoriser des publications en production, ajouter une bibliothèque de décodage/réencodage JPEG compatible avec le runtime Pages Functions (WASM ou équivalent), la tester sur les images malformées et les fichiers de grande dimension, puis ne stocker que le résultat réencodé. En attendant, l'interface et l'API doivent rester en environnement de test.

## Vérifications avant production

- Sans session Access, `/admin/` et toutes les routes `/api/admin/*` sont inaccessibles.
- Un utilisateur Access absent de D1 reçoit 403.
- Un compte technique ne peut pas créer ou désactiver un compte administrateur.
- Le quatrième compte technique est refusé par D1.
- Un faux JPEG, un fichier tronqué, un JPEG EXIF, un fichier de 500 000 octets ou plus et une largeur supérieure à 1 200 px sont refusés.
- Une photo sans confirmation de consentement ou sans texte alternatif ne peut pas être publiée.
- Un brouillon n'apparaît jamais dans l'API galerie publique.
- Un objet R2 ne peut être lu publiquement qu'après vérification de son statut publié dans D1.
- Si la suppression R2 échoue, la ligne D1 est conservée et l'échec est journalisé.
- Effectuer le test final depuis un vrai téléphone Android avec un original de plus de 4 Mo et vérifier le fichier réellement reçu dans R2.

## État de la livraison

Ce dépôt contient l'interface, le traitement navigateur, les fonctions Pages et les tests de validation. Les ressources D1/R2, la configuration Access, les variables d'environnement et l'initialisation du compte principal restent des opérations de configuration Cloudflare avant toute activation en production.
