# Administration photo FSF Burundi — configuration sans carte bancaire

## Architecture retenue

- Cloudflare Pages sert le site public et les Pages Functions.
- D1 conserve les comptes, sessions, journaux et JPEG optimisés sous forme de BLOB.
- Aucun Cloudflare Access, Zero Trust ou R2 n'est requis pour cette première version.
- Le code n'utilise aucun domaine Pages en dur : les API et ressources du site sont appelées avec des chemins commençant par `/`, relatifs à l'hôte courant.
- L'architecture garde une séparation de stockage : les accès aux photos passent par des fonctions dédiées. Une future migration D1-BLOB vers R2 ne devra pas changer les URL publiques.

## Ressources Cloudflare

Créer une base D1 gratuite depuis le tableau de bord Cloudflare, puis ajouter au projet Pages un binding D1 nommé exactement `DB`. Aucun binding R2 n'est utilisé dans cette version.

Dans les paramètres Pages > Settings > Variables and Secrets, définir `AUTH_RATE_LIMIT_PEPPER` comme variable secrète d'au moins 32 caractères aléatoires. Générer cette valeur localement avec un gestionnaire de mots de passe ou un générateur cryptographique ; ne jamais la placer dans Git ni la communiquer dans une conversation. La même valeur doit être utilisée en Production et Preview, ou des valeurs indépendantes pour chaque environnement.

Appliquer `migrations/0001_initial.sql` une seule fois à une base D1 neuve. Cette branche adapte le schéma initial qui n'a pas encore été confirmé comme appliqué en production. **Si une base D1 existe déjà et contient l'ancien schéma PR2 (`primary_admin` / `technical_admin`), ne pas exécuter ce fichier modifié dessus** : il faudra une migration `0002` de mise à niveau dédiée, après inspection du schéma réel. La migration crée les tables d'administration, de sessions, de tentatives de connexion, de photos et d'audit.

## Création manuelle du premier compte principal dans D1

Cette opération est faite par le propriétaire directement dans son tableau de bord Cloudflare. L'assistant n'a pas besoin de connaître ni de recevoir le mot de passe.

1. Déployer cette branche sur un environnement Preview Pages relié à une base D1 de test, ou attendre la fusion et le déploiement de la version validée.
2. Ouvrir `/admin/hash-generator.html` sur le domaine HTTPS du site.
3. Saisir l'adresse e-mail et choisir un mot de passe long (au moins 12 caractères).
4. Cliquer sur « Générer la commande SQL ». Le calcul PBKDF2-SHA-256 à 310 000 itérations est exécuté localement dans le navigateur. Le mot de passe n'est envoyé à aucune API ; seul le sel et le hash apparaissent dans la commande SQL.
5. Copier la commande générée.
6. Dans Cloudflare Dashboard, ouvrir Workers & Pages > D1 > la base FSF > Console.
7. Coller et exécuter la commande SQL. Elle crée un seul compte `principal`. La contrainte de base empêche la création d'un deuxième principal.
8. Revenir à `/admin/` et se connecter avec l'adresse et le mot de passe choisis.
9. Fermer la page du générateur et effacer la commande copiée du presse-papiers si l'appareil le permet.

Ne jamais saisir le mot de passe dans l'éditeur SQL. Ne jamais envoyer la commande SQL complète à un tiers : elle contient le hash d'authentification.

L'initialisation publique est volontairement désactivée : le premier compte doit être créé par le propriétaire dans la Console D1.

## Authentification et sessions

- Hachage : PBKDF2-SHA-256, sel aléatoire de 16 octets, 310 000 itérations.
- Le mot de passe en clair n'est jamais stocké dans D1.
- Session : jeton aléatoire 256 bits ; seule son empreinte SHA-256 est stockée en D1.
- Cookie : `HttpOnly; Secure; SameSite=Strict; Path=/`, expiration absolue de 12 heures.
- Les mutations vérifient l'en-tête Origin et refusent les requêtes cross-site.
- Cinq échecs de connexion par empreinte e-mail/IP sur une fenêtre de 15 minutes déclenchent un blocage temporaire.
- Le fingerprint de limitation est dérivé avec `AUTH_RATE_LIMIT_PEPPER` ; aucune adresse IP brute n'est enregistrée.
- Les sessions expirées ou associées à un compte désactivé sont refusées.
- La désactivation d'un compte révoque ses sessions.

## Rôles

- `principal` : seul rôle pouvant créer ou désactiver les autres comptes.
- `technique` : accès aux fonctions de gestion photo.
- `editeur` : accès aux fonctions éditoriales de la galerie.
- La base limite à un seul compte principal et à trois comptes techniques. Le nombre de comptes éditeurs n'est pas plafonné par cette règle.
- Les comptes sont désactivés plutôt que supprimés afin de conserver l'historique d'audit.

Le principal crée chaque compte avec une adresse e-mail, un rôle et un mot de passe initial individuel. Le titulaire peut ensuite le modifier depuis son espace privé. Le mot de passe initial doit être communiqué par un canal privé et changé par son titulaire.

## Stockage photo provisoire D1-BLOB

Le JPEG validé est stocké dans la colonne `photos.image_blob`, dans la même base D1 que ses métadonnées. La clé `object_key` reste une référence logique opaque de type `d1:<id>` afin de faciliter une future migration.

Limites Cloudflare documentées au 24 décembre 2026 :
- maximum de 2 000 000 octets par BLOB ou ligne ;
- quota Free : 500 MB par base, 5 GB de stockage total de compte ;
- 5 millions de lignes lues et 100 000 lignes écrites par jour sur le niveau gratuit.

La photo produite par le pipeline doit rester strictement sous 500 000 octets, ce qui est inférieur à la limite par ligne. Cette solution convient à une petite galerie provisoire, mais D1 n'est pas un stockage objet : les téléchargements d'images consomment les lectures D1 et peuvent ralentir les fonctions. Surveiller les quotas et conserver une sauvegarde régulière. Pour un volume important, migrer vers R2 dès qu'un moyen de paiement est disponible.

## Traitement photo et limites de cette étape

Le parcours actuel de l'interface transmet encore un JPEG déjà optimisé par le navigateur ; l'API le décode et le réencode côté serveur avant son insertion dans D1. Cette correction de stockage ne doit pas être considérée comme la résolution du chantier précédent sur la réception et le traitement côté serveur des originaux JPEG/PNG de plus de 4 Mo, notamment l'orientation EXIF 6/8. Cette recette et la prise en charge serveur complète des originaux restent à finaliser avant production.

HEIC/HEIF reste refusé explicitement.

## Déploiement Pages

- Root directory : racine du dépôt.
- Build command : `npm run build`.
- Output directory : `dist`.
- Binding D1 : `DB`.
- Variable secrète : `AUTH_RATE_LIMIT_PEPPER`.
- Aucun binding `PHOTOS`, aucune variable `ACCESS_ISSUER` ou `ACCESS_AUD`.
- Garder les routes Functions limitées à `/admin/*`, `/api/admin/*`, `/api/auth/*` et `/api/gallery/*`. Les fichiers statiques publics ne doivent pas invoquer le middleware.

## Tests avant activation publique

- Création du principal via la Console D1 avec hash généré localement.
- Un deuxième principal est refusé.
- Login correct crée un cookie HttpOnly ; mot de passe erroné retourne une erreur générique.
- Cinq échecs déclenchent HTTP 429 ; le compteur est remis à zéro après la fenêtre.
- Session expirée, cookie absent ou compte inactif : HTTP 401.
- Déconnexion supprime la session et expire le cookie.
- Un compte technique ou éditeur ne peut pas créer/désactiver de comptes.
- La désactivation par le principal révoque toutes les sessions du compte ciblé.
- Une photo publiée uniquement avec consentement confirmé et texte alternatif est servie par l'API galerie.
- Les brouillons restent invisibles publiquement.
- Aucune route n'expose un BLOB avant vérification du statut publié dans D1.
