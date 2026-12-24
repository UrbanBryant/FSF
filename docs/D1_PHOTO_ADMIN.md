# Schéma D1 — administration photo FSF Burundi

Cette migration prépare la base Cloudflare D1 utilisée par le site Pages. Elle ne crée pas automatiquement la base ni le binding Cloudflare.

## Comptes et rôles

- `principal` : un seul compte, seul habilité à créer et désactiver les autres comptes.
- `technique` : au maximum trois comptes ; peut ajouter des photos et gérer les brouillons, mais ne peut pas publier ni retirer une publication.
- `editeur` : peut modifier les métadonnées et publier/retirer les photos, mais ne peut pas créer ni désactiver des administrateurs et ne peut pas supprimer les photos.
- Les comptes désactivés sont conservés pour préserver l'historique d'audit.
- Les mots de passe sont stockés sous forme de hash PBKDF2-SHA-256 avec sel aléatoire individuel et nombre d'itérations. Aucun mot de passe en clair ne doit être stocké dans D1.

## Tables d'authentification

- `admin_users` : identité, rôle, statut actif et hash du mot de passe.
- `admin_sessions` : empreinte SHA-256 des jetons de session aléatoires, date d'expiration et identifiant du compte.
- `auth_attempts` : fingerprint HMAC e-mail/IP et compteurs de tentatives ; aucune adresse IP brute n'est stockée.
- Le cookie de session est HttpOnly, Secure, SameSite=Strict, Path=/ et expire après 12 heures.
- Les sessions expirées et celles d'un compte désactivé sont refusées. La désactivation d'un compte révoque ses sessions.
- Les mutations sont protégées par contrôle Origin et refus des requêtes cross-site.

## Création du premier principal

Ne pas créer de formulaire public ouvert qui permettrait au premier visiteur de s'approprier le compte principal.

Le propriétaire génère le sel et le hash PBKDF2 localement dans son navigateur via `/admin/hash-generator.html`, copie la commande SQL générée, puis l'exécute lui-même dans Workers & Pages > D1 > base FSF > Console. Le mot de passe n'est pas transmis au serveur et l'assistant ne le reçoit pas.

La migration limite la base à un seul rôle `principal`. La création manuelle SQL est donc à usage unique.

## Photos et stockage D1-BLOB

- Les images sont des JPEG optimisés, stockés dans `photos.image_blob` avec leurs métadonnées.
- Les nouveaux éléments sont toujours des brouillons.
- La publication exige `consent_confirmed = 1`, un texte alternatif descriptif et une date de publication.
- Les photos publiques sont délivrées uniquement après interrogation D1 vérifiant le statut publié et le consentement.
- Les identifiants sont immuables ; les événements d'audit sont append-only.
- Les colonnes de métadonnées n'acceptent pas de noms d'enfants, de dossiers individuels, de données médicales ou d'adresses précises.

D1 impose une limite maximale de 2 000 000 octets par BLOB ou ligne. Les fichiers photo produits par l'API doivent rester sous 500 000 octets. Cette solution est temporaire et adaptée à une petite galerie ; D1 n'est pas un stockage objet. Les quotas de lecture/écriture du niveau gratuit s'appliquent aux téléchargements d'images.

## Exécution des tests

Avec Python 3 :

```sh
python3 tests/test_d1_schema.py
```

Les tests utilisent SQLite localement. Ils vérifient les limites de rôles, les comptes principaux protégés, les identifiants stables, les événements d'audit immuables, les règles de publication, les limites des photos et les relations par identifiant.

## Déploiement

- Base D1 liée à Pages sous le nom exact `DB`.
- Aucun binding R2 n'est requis.
- Configurer `AUTH_RATE_LIMIT_PEPPER` comme variable secrète Pages, d'au moins 32 caractères aléatoires.
- Appliquer `migrations/0001_initial.sql` une seule fois.
- Les Pages Functions ne doivent être invoquées que pour `/admin/*`, `/api/auth/*`, `/api/admin/*` et `/api/gallery/*`.
- Cloudflare Access / Zero Trust pourra être ajouté plus tard comme couche supplémentaire devant cette authentification, sans remplacer les rôles D1 ni les sessions.
