# Déploiement de l'administration photo — FSF Burundi

## Architecture

L'administration est une partie du projet Cloudflare Pages : pages statiques sous `dist/admin/` et fonctions serveur Pages sous `functions/`. Elle ne nécessite pas de Worker autonome.

- Cloudflare Access protège `/admin/*` et `/api/admin/*`.
- Le middleware Pages vérifie lui-même la signature RS256 du JWT Access, son issuer, son audience, son expiration et l'adresse e-mail.
- D1 autorise uniquement les adresses présentes dans `admin_users` avec `active = 1`.
- Les événements de création/désactivation d'un compte journalisent l'auteur (`actor_id`) et le compte cible (`target_admin_id`).
- R2 reste privé. Aucun domaine public R2 ne doit être activé.
- Les visiteurs publics peuvent uniquement lire les photos publiées par l'intermédiaire de l'API galerie.
- Le navigateur compresse les images avant envoi ; le serveur les décode intégralement puis les réencode en JPEG avant le stockage R2. Le fichier original n'est jamais conservé.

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
3. L'interface affiche l'aperçu, les dimensions et le poids compressés.
4. Le navigateur bloque l'envoi si le JPEG n'est pas strictement inférieur à 500 000 octets.
5. L'API contrôle la taille du formulaire, puis vérifie la structure JPEG et ses dimensions avant de lancer le décodeur WASM MozJPEG.
6. Le serveur décode réellement le flux de pixels avec `@jsquash/jpeg` version `1.6.0`, demande la prise en compte de l'orientation, puis réencode les pixels en JPEG. Les données EXIF, APPn et commentaires ne sont pas recopiés dans le nouveau fichier.
7. Le serveur vérifie à nouveau la structure, les dimensions, l'absence de métadonnées et la taille du JPEG produit. Seul ce fichier réencodé, strictement inférieur à 500 000 octets, est envoyé vers R2.
8. Le nouveau fichier est enregistré comme brouillon dans D1. La publication exige la confirmation des autorisations nécessaires et un texte alternatif descriptif.
9. Une photo publiée peut être retirée de la galerie ; cette action remet son statut en brouillon, efface la date de publication et réinitialise la confirmation de consentement.
10. L'API publique ne sert que les lignes publiées et confirmées ; les réponses galerie sont configurées sans cache pour permettre le retrait immédiat.

HEIC/HEIF est volontairement refusé dans cette version tant qu'une bibliothèque fiable n'a pas été intégrée et testée sur de vrais appareils. Le navigateur ne transmet jamais le fichier original en secours.

## Dépendance et validation JPEG côté serveur

Le décodage et le réencodage sont assurés par `@jsquash/jpeg` (`1.6.0`), qui utilise MozJPEG en WebAssembly. Les modules WASM de décodage et d'encodage sont importés explicitement dans le code Pages Functions ; ils ne sont ni téléchargés à l'exécution ni chargés depuis un CDN. La dépendance est épinglée à une version exacte dans `package.json`.

La CI installe cette dépendance, compile les Pages Functions et leurs modules WASM, puis exécute des tests avec le vrai codec : création d'une image JPEG, décodage/réencodage, suppression d'un segment de métadonnées, rejet d'un flux de pixels tronqué et vérification des limites de dimensions et de taille.

## Vérifications avant production

- Sans session Access, `/admin/` et toutes les routes `/api/admin/*` sont inaccessibles.
- Un utilisateur Access absent de D1 reçoit 403.
- Un compte technique ne peut pas créer ou désactiver un compte administrateur.
- Le quatrième compte technique est refusé par D1.
- Un JPEG malformé, un flux tronqué, un fichier de 500 000 octets ou plus, une largeur supérieure à 1 200 px ou plus de 12 mégapixels sont refusés.
- Les photos avec métadonnées sont décodées puis réencodées ; les métadonnées ne sont pas conservées dans le fichier R2.
- Une photo sans confirmation de consentement ou sans texte alternatif ne peut pas être publiée.
- Un brouillon n'apparaît jamais dans l'API galerie publique.
- Un objet R2 ne peut être lu publiquement qu'après vérification de son statut publié dans D1.
- Si la suppression R2 échoue, la ligne D1 est conservée et l'échec est journalisé.
- Effectuer le test final depuis un vrai téléphone Android avec un original de plus de 4 Mo et vérifier le fichier réencodé réellement reçu dans R2.

## État de la livraison

Cette correction ajoute la validation complète des pixels JPEG dans les fonctions Pages et des tests d'intégration du vrai codec. Les ressources D1/R2, la configuration Access, les variables d'environnement, l'initialisation du compte principal et le test final sur téléphone restent des opérations de configuration ou de recette Cloudflare avant toute activation en production.
