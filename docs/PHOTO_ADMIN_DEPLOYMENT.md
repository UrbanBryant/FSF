# Déploiement de l'administration photo — FSF Burundi

## Architecture retenue

L'administration est intégrée à Cloudflare Pages et utilise uniquement une base Cloudflare D1 liée au projet Pages.

- Le site public est servi par Cloudflare Pages.
- Les routes /admin/* et /api/admin/* sont protégées par une authentification propre à l'application.
- Le développeur et chaque administrateur disposent d'un code d'accès aléatoire personnel de 256 bits, généré par le serveur et affiché une seule fois.
- D1 conserve uniquement l'empreinte SHA-256 du code d'accès. Le code en clair n'est jamais enregistré.
- Après connexion, D1 conserve seulement l'empreinte d'un jeton de session aléatoire. Le navigateur reçoit un cookie Secure, HttpOnly, SameSite=Strict, durée maximale de 12 heures.
- Les sessions expirées ou révoquées sont refusées. La désactivation d'un compte révoque immédiatement ses sessions. Le Développeur ne peut pas renouveler son propre code depuis l'interface ; la récupération se fait par procédure D1 contrôlée.
- Les essais de connexion sont limités par adresse IP, dont seule l'empreinte SHA-256 est enregistrée.
- Les photos optimisées sont enregistrées comme BLOB dans D1. Aucun bucket R2, URL publique R2, dépôt Git de photos ou jeton GitHub n'est requis.
- La galerie publique peut lire uniquement les lignes au statut published, avec consentement confirmé et developer_only = 0.
- Un administrateur qui retire une publication la place en brouillon privé réservé au développeur. Le développeur peut vérifier et republier, ou supprimer définitivement.
- Le fichier original n'est jamais transmis au serveur : seul le JPEG optimisé est téléversé.

Cloudflare Access / Zero Trust n'est pas utilisé par cette version. Les variables ACCESS_ISSUER et ACCESS_AUD ne sont donc pas nécessaires.

## Rôles

Deux rôles seulement sont utilisés :

| Rôle affiché | Valeur interne | Autorisations |
|---|---|---|
| Développeur | primary_admin | Gérer les photos, gérer les comptes administrateurs, renouveler leurs codes, republier les photos retirées, supprimer définitivement |
| Administrateur | technical_admin | Gérer les photos, créer des comptes Administrateur et renouveler son code ou celui d'un autre Administrateur ; ne peut pas désactiver un compte |

Le Développeur ne peut pas être désactivé par les opérations ordinaires de l'application. Trois comptes Administrateur au maximum peuvent être créés.

La désactivation d'un Administrateur révoque toutes ses sessions. Son compte et les événements d'audit sont conservés.

## Configuration Cloudflare Pages

Conserver les paramètres du site public :

- Root directory : champ vide (racine du dépôt).
- Build command : npm run build.
- Build output directory : dist.
- Branche de production : main, après fusion de la migration Pages et de la correction d'administration.

Le répertoire functions/ doit rester à la racine du dépôt, à côté de site/ et scripts/. Cloudflare Pages le détecte comme Pages Functions. Il ne faut pas configurer un Worker indépendant.

## Base D1 et migrations

Créer une base D1 pour l'administration photo et configurer uniquement le binding suivant dans Cloudflare Pages :

| Type | Nom du binding | Ressource |
|---|---|---|
| D1 database | DB | Base FSF photo |

Appliquer les migrations dans cet ordre :

1. migrations/0001_initial.sql
2. migrations/0002_auth_sessions_and_d1_photo_blobs.sql

La migration 0002 ajoute les sessions, les limites d'essais de connexion, le hash du code d'accès et le BLOB des photos. Elle reconstruit la table d'audit en conservant les événements existants et ajoute les actions de rotation de code et de retrait à la revue du développeur.

**Attention aux anciennes photos :** cette architecture suppose qu'aucune photo existante ne dépend déjà d'un objet R2. Si un ancien déploiement a déjà enregistré des photos ou des clés d'objets R2, il faut préparer une migration des fichiers et vérifier chaque BLOB D1 avant de basculer la galerie. La migration SQL seule ne copie pas les objets d'un bucket.

## Initialisation unique du compte Développeur

1. Dans les secrets Cloudflare Pages, définir FSF_BOOTSTRAP_TOKEN avec une valeur aléatoire longue d'au moins 32 caractères. Ne jamais l'inscrire dans Git ni dans un message public.
2. Déployer la version avec cette correction et appliquer les deux migrations D1.
3. Ouvrir /admin/bootstrap.html sur le domaine Pages HTTPS.
4. Saisir l'adresse e-mail du Développeur et le secret FSF_BOOTSTRAP_TOKEN.
5. L'application génère un code d'accès personnel aléatoire de 256 bits et crée la session du Développeur.
6. Copier le code affiché une seule fois et le conserver dans un gestionnaire de mots de passe sécurisé.
7. Supprimer ensuite le secret FSF_BOOTSTRAP_TOKEN des paramètres Pages. La procédure d'initialisation ne fonctionnera plus sans ce secret et ne pourra pas créer un deuxième Développeur.

Si la base contient déjà la ligne primary_admin créée par une ancienne procédure, l'initialisation peut lui attribuer le premier code seulement si l'adresse correspond et qu'aucun code n'a encore été enregistré. Les comptes existants et leurs droits doivent être vérifiés avant cette opération.

### Récupération du code du Développeur

Si le Développeur perd son code, un opérateur autorisé doit intervenir directement dans D1, après avoir vérifié son identité et effectué une sauvegarde :

1. Révoquer ses sessions existantes en mettant revoked_at à la date actuelle pour toutes les lignes auth_sessions liées au compte primary_admin.
2. Mettre access_key_hash et access_key_rotated_at à NULL sur l'unique ligne primary_admin.
3. Définir un nouveau FSF_BOOTSTRAP_TOKEN comme secret temporaire Cloudflare Pages.
4. Utiliser /admin/bootstrap.html avec l'adresse exacte du compte Développeur pour obtenir un nouveau code.
5. Retirer immédiatement FSF_BOOTSTRAP_TOKEN des secrets Pages et conserver le nouveau code dans un gestionnaire de mots de passe.

Ne jamais exécuter cette récupération par une route publique sans le secret temporaire et ne jamais placer un code ou un jeton dans Git.


## Accès des Administrateurs

Le Développeur et les Administrateurs peuvent créer des comptes dans l'administration en saisissant une adresse e-mail. Le serveur génère un code d'accès personnel ; ce code est affiché une seule fois à la personne qui crée le compte. Elle doit le transmettre à l'administrateur concerné par un canal privé distinct du site.

Le code est un secret de connexion, pas un mot de passe choisi par l'utilisateur. Il doit être stocké dans un gestionnaire de mots de passe. Ne pas le publier dans GitHub, dans les issues, dans les journaux ou dans les conversations.

Si un Administrateur perd son code, le Développeur ou un autre Administrateur peut le renouveler. Un Administrateur peut aussi renouveler son propre code depuis sa session active ; cette session reste active sur l'appareil utilisé, tandis que les autres sessions sont révoquées. Seul le Développeur peut désactiver un compte Administrateur.

La connexion est limitée à dix essais incorrects par adresse IP dans une fenêtre de quinze minutes. Les empreintes d'IP sont conservées temporairement pour le contrôle des tentatives.

## Protection des photos

Le navigateur :

1. accepte les JPEG et PNG ;
2. corrige l'orientation à partir des informations disponibles lors du décodage ;
3. redimensionne à 1 200 px de largeur maximum sans agrandissement et limite la surface à 12 mégapixels ;
4. convertit en JPEG et essaie plusieurs qualités jusqu'à produire un fichier strictement inférieur à 500 000 octets ;
5. montre l'aperçu, les dimensions et le poids avant l'envoi.

Le serveur contrôle la taille du formulaire, décode le JPEG avec @jsquash/jpeg version 1.6.0, rejette les flux incomplets ou corrompus, réencode les pixels sans recopier les segments de métadonnées et vérifie une nouvelle fois les dimensions et le poids. Seul le résultat est stocké dans D1.

HEIC/HEIF est volontairement refusé tant qu'une bibliothèque fiable n'a pas été intégrée et testée sur de vrais appareils. Le navigateur n'envoie jamais l'original en secours.

## Capacité et sauvegardes D1

La limite de stockage d'un BLOB/une ligne D1 est de 2 Mo. Chaque photo FSF est plafonnée à moins de 500 Ko, et D1 vérifie que file_size_bytes correspond exactement à la longueur du BLOB, donc compatible avec cette limite. Le stockage gratuit D1 est limité en volume et en opérations ; cette approche convient à une galerie d'organisation de taille modérée, pas à une photothèque massive.

Suivre régulièrement la consommation D1 et prévoir des exports/sauvegardes hors site. Les fonctions de restauration D1 peuvent conserver des versions antérieures pendant une période limitée : une suppression de photo dans l'application l'enlève immédiatement de la galerie et de la table courante, mais ne doit pas être présentée comme une destruction instantanée de toutes les copies de sauvegarde gérées par le fournisseur.

## Tests obligatoires avant activation publique de l'administration

- Sans cookie de session valide, /admin/ redirige vers la connexion et /api/admin/* renvoie 401.
- Les pages de connexion et leurs seuls fichiers statiques nécessaires restent accessibles sans session.
- Les requêtes de connexion et d'initialisation provenant d'une autre origine sont refusées.
- Un code incorrect ne crée aucune session ; le dépassement du nombre d'essais renvoie 429.
- Un code révoqué ou expiré ne permet plus d'accéder à l'administration.
- Un Administrateur peut créer un autre compte et renouveler le code d'un autre Administrateur, mais ne peut désactiver aucun compte.
- Le quatrième compte Administrateur est refusé par D1.
- Une photo brouillon ou réservée au Développeur n'apparaît pas dans la galerie publique ni dans la liste d'un Administrateur.
- La suppression par un Administrateur conserve la photo comme brouillon privé pour revue par le Développeur.
- Le Développeur peut republier après une nouvelle vérification du consentement, ou supprimer définitivement la ligne et son BLOB.
- Un JPEG malformé, tronqué, de 500 000 octets ou plus, de plus de 1 200 px de largeur ou de plus de 12 mégapixels est refusé.
- Effectuer les tests avec de vraies photos Android, y compris les orientations EXIF 6 et 8 et un original de plus de 4 Mo.
- Vérifier le temps CPU réel des Pages Functions sur le forfait Cloudflare utilisé : le décodage et le réencodage WASM peuvent être coûteux, surtout pour les images de grande résolution. Les tests de compilation ne remplacent pas ce test en environnement Preview.

## Confidentialité du dépôt Git et transfert futur à la Fraternité

Le site public et son code source ont des niveaux de visibilité différents :

- Rendre le dépôt Git privé protège le code, les commits et les fichiers du dépôt.
- Cela ne rend pas le site Cloudflare Pages privé. Le site public reste consultable à son URL tant que sa configuration Pages et son domaine le permettent.
- Les photos téléversées dans D1 ne sont pas ajoutées au dépôt Git et ne sont donc pas présentes dans son historique.

Lorsque le développement sera terminé et validé :

1. Effectuer une sauvegarde contrôlée du dépôt et des paramètres de déploiement.
2. Rendre le dépôt privé, après vérification de l'accès nécessaire pour Cloudflare Pages.
3. Transférer le dépôt vers le compte ou l'organisation GitHub officielle de la Fraternité via la fonction de transfert GitHub ; ne pas supprimer manuellement le dépôt d'origine avant confirmation du transfert.
4. Autoriser l'intégration Cloudflare Pages au nouveau compte/à l'organisation, puis vérifier la branche de production, les secrets, le binding D1 et le déploiement.
5. Une fois le transfert vérifié et le site opérationnel, supprimer l'accès personnel ou l'ancien dépôt selon la procédure GitHub.

La confidentialité du dépôt ne remplace pas les contrôles d'accès de l'administration ni la protection des données D1.

## État

Cette branche corrective retire Cloudflare Access et R2 du code de l'administration. Elle ajoute l'authentification par code aléatoire, les sessions D1 et le stockage BLOB D1. L'activation réelle dépend encore de l'application des migrations, de la configuration du secret temporaire, des tests en Preview, des essais Android et de la vérification des limites CPU/stockage du forfait Cloudflare.
