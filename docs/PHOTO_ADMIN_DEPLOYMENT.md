# Administration photo FSF Burundi — Plan B sans carte bancaire

## Architecture

- Cloudflare Pages sert le site public et les Pages Functions.
- D1 conserve les comptes, sessions, journaux et JPEG optimisés en BLOB.
- Aucun Cloudflare Access, Zero Trust ou R2 n'est requis pour le démarrage.
- Les chemins d'API et d'images sont relatifs à l'hôte ; le domaine pourra changer via DNS et configuration Pages.
- Les fonctions photo utilisent une couche d'accès distincte afin de permettre une future migration D1-BLOB vers R2 sans changer les URL publiques.

## Ressources

Créer une base D1 gratuite et lier Pages via un binding nommé exactement `DB`. Configurer `AUTH_RATE_LIMIT_PEPPER` comme secret Pages, avec au moins 32 caractères aléatoires. Générer cette valeur localement ; ne jamais la placer dans Git.

Appliquer `migrations/0001_initial.sql` uniquement à une base D1 neuve. Cette migration remplace la structure historique PR2. Si une base a déjà reçu l'ancien schéma, ne pas rejouer le fichier : établir d'abord son schéma réel et préparer une migration `0002` spécifique.

## Création du premier développeur dans D1

Le propriétaire crée lui-même le premier compte développeur :

1. Déployer la version validée sur un domaine HTTPS Pages relié à une base D1 de test ou attendre son déploiement après fusion.
2. Ouvrir `/admin/hash-generator.html`.
3. Saisir sa propre adresse e-mail et son mot de passe (12 caractères minimum).
4. Cliquer sur « Générer la commande SQL ». PBKDF2-SHA-256 à 310 000 itérations est calculé localement dans le navigateur.
5. Copier la commande SQL générée.
6. Dans Cloudflare Dashboard, ouvrir Workers & Pages > D1 > base FSF > Console, coller la commande puis l'exécuter.
7. Revenir à `/admin/` et se connecter.

Le mot de passe n'est transmis à aucune API. Le SQL contient seulement un sel et un hash. Ne jamais partager cette commande, même si le mot de passe lui-même n'y figure pas.

L'initialisation publique est désactivée. Seul le développeur est créé manuellement ; les comptes administrateurs seront créés depuis l'interface.

## Deux rôles

- `developer` / Développeur : accès complet ; seul rôle autorisé à désactiver des administrateurs et à supprimer définitivement des photos. Pour le moment, le propriétaire est le seul développeur.
- `admin` / Administrateur : peut gérer les photos, publier/retirer des photos, créer d'autres comptes administrateurs, mais ne peut pas désactiver de compte.

Chaque compte reçoit son mot de passe individuel. La personne peut ensuite le modifier dans son espace privé. Les mots de passe initiaux doivent être communiqués par un canal privé.

## Conservation des photos retirées

Un administrateur peut retirer une photo de la galerie ou demander sa suppression ; dans les deux cas la photo n'est pas détruite. Elle devient un brouillon avec `developer_review_required = 1`. Son BLOB, sa légende, son texte alternatif et l'état de consentement sont conservés.

La photo devient invisible aux visiteurs. Elle apparaît dans l'espace d'administration avec la mention « Brouillon — vérification développeur ». Un administrateur ne peut pas la republier.

Le développeur peut alors :
- la republier si le retrait était une erreur et si le consentement reste valable ;
- ou la supprimer définitivement depuis l'action réservée au rôle développeur.

La suppression définitive efface la ligne D1 et le BLOB, et ajoute un événement au journal d'audit.

## Authentification et sécurité

- PBKDF2-SHA-256, sel individuel de 16 octets, 310 000 itérations.
- Token de session aléatoire de 256 bits ; empreinte SHA-256 conservée en D1.
- Cookie `__Host-fsf_admin_session`, HttpOnly, Secure, SameSite=Strict, Path=/, expiration absolue de 12 h.
- Limitation à cinq échecs par fingerprint HMAC e-mail/IP sur 15 minutes.
- Secret requis : `AUTH_RATE_LIMIT_PEPPER`.
- Contrôle Origin et refus des mutations cross-site.
- Les sessions expirées ou appartenant à un compte inactif sont refusées.
- La désactivation par le développeur révoque les sessions de l'administrateur concerné.
- Les comptes ne sont jamais supprimés par la gestion ordinaire.

## Limites D1-BLOB

Le JPEG validé est conservé dans `photos.image_blob`. Les dérivés restent sous 500 000 octets. D1 impose une limite de 2 000 000 octets par BLOB/ligne ; le quota gratuit de stockage et les limites de lectures/écritures s'appliquent. D1 convient pour commencer avec une petite galerie, mais n'est pas un stockage objet. Prévoir des sauvegardes et surveiller les quotas. Pour une photothèque plus importante, migrer vers R2 dès qu'un moyen de paiement est disponible.

## Traitement photo : travail encore nécessaire

Le navigateur envoie encore actuellement un JPEG déjà compressé. L'API réencode côté serveur ce JPEG, mais ne reçoit pas encore les originaux volumineux JPEG/PNG. Le traitement serveur complet des originaux, notamment orientation EXIF 6/8 et recette d'une photo Android de plus de 4 Mo, reste un blocage avant activation publique. HEIC/HEIF reste refusé.

## Pages

- Root directory : racine du dépôt.
- Build command : `npm run build`.
- Output directory : `dist`.
- Binding D1 : `DB`.
- Secret Pages : `AUTH_RATE_LIMIT_PEPPER`.
- Aucun binding `PHOTOS`, aucune variable Access requise dans la version Plan B.
- Les Pages Functions restent limitées à `/admin/*`, `/api/auth/*`, `/api/admin/*` et `/api/gallery/*`.

## Vérifications avant activation

- Connexion et déconnexion, session expirée, compte inactif.
- Cinq échecs déclenchent HTTP 429.
- Un administrateur peut créer un autre compte administrateur mais ne peut désactiver personne.
- Un administrateur peut ajouter et publier une photo.
- Retirer une publication conserve le BLOB, le brouillon et le consentement, puis interdit la republication par un administrateur.
- Le développeur peut republier cette photo ou la supprimer définitivement.
- La galerie publique ne sert jamais les brouillons ni les photos en vérification développeur.


## Gestion des accès administrateurs — PR #8

- Le changement du mot de passe au premier accès n'est pas obligatoire.
- Chaque titulaire peut modifier volontairement son propre mot de passe dans son espace privé. La modification invalide ses sessions existantes et nécessite une nouvelle connexion.
- En cas de mot de passe oublié, l'utilisateur contacte le développeur. Depuis « Comptes administrateurs », le développeur définit un nouveau mot de passe pour le compte administrateur actif. Le système révoque immédiatement toutes les sessions de ce compte et inscrit l'action dans le journal D1.
- Le nouveau mot de passe est transmis au titulaire par un canal privé choisi par l'organisation. Aucun courriel automatique ni lien public de réinitialisation n'est utilisé dans cette version.
- Le développeur peut également révoquer toutes les sessions d'un administrateur sans changer son mot de passe.
- Les opérations de réinitialisation et de révocation sont contrôlées côté Pages Functions : un compte administrateur ne peut pas les appeler, même en modifiant l'interface.
- La désactivation d'un compte administrateur par le développeur révoque également toutes ses sessions.
