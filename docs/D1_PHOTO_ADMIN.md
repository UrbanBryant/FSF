# Administration photo FSF Burundi — schéma D1

## Rôles

La première version utilise exactement deux rôles :

- `developer` (Développeur) : rôle du propriétaire et des personnes de confiance chargées de la supervision technique. Il peut tout faire, désactiver des comptes administrateurs, republier les photos mises en vérification et supprimer définitivement des photos. Un compte développeur ne peut jamais être rétrogradé ni désactivé par une mise à jour, même si plusieurs développeurs actifs existent.
- `admin` (Administrateur) : peut gérer les photos, ajouter, modifier, publier, retirer de la galerie et envoyer une photo en brouillon à la file de vérification développeur. Il peut créer d'autres comptes administrateurs, mais ne peut ni désactiver ni supprimer un compte.

Les comptes développeur sont créés manuellement dans D1 par le propriétaire. L'interface de gestion crée uniquement des comptes `admin`. Les routes de gestion vérifient le rôle `developer` côté serveur.

## Authentification

- `admin_users` contient l'identité, le rôle, le statut actif et le hash PBKDF2-SHA-256 avec sel individuel.
- Aucun mot de passe en clair n'est enregistré dans D1.
- `admin_sessions` stocke uniquement l'empreinte SHA-256 des jetons de session aléatoires.
- `auth_attempts` conserve un fingerprint HMAC e-mail/IP et le compteur d'échecs ; aucune adresse IP brute n'est stockée.
- Cookie de session `HttpOnly; Secure; SameSite=Strict; Path=/`, expiration de 12 heures.
- Cinq échecs sur 15 minutes déclenchent une limitation temporaire.
- Les mutations contrôlent Origin et refusent les requêtes cross-site.
- Désactiver ou supprimer un administrateur révoque toutes ses sessions.

## Premier compte développeur

Ne pas laisser un formulaire public créer le premier développeur. Le propriétaire génère le sel et le hash PBKDF2 localement dans son navigateur via `/admin/hash-generator.html` sur le site HTTPS. PBKDF2 est calculé uniquement dans le navigateur ; aucun mot de passe n'est transmis au serveur. La page est `noindex` et la création effective du compte exige une commande exécutée manuellement dans D1, copie la commande SQL produite et l'exécute lui-même dans Workers & Pages > D1 > base FSF > Console.

Le mot de passe ne quitte pas le navigateur. Le générateur insère le rôle `developer`. Ne jamais partager la commande SQL générée, car elle contient le hash d'authentification.

## Suppression et conservation des photos

Il existe trois actions distinctes :

1. **Retirer une publication** : la photo quitte la galerie publique, son statut devient `draft`, son BLOB, ses métadonnées et sa confirmation de consentement sont conservés, et `developer_review_required` passe à 1.
2. **Envoyer une photo en brouillon au développeur** : même conservation, même drapeau de vérification. Un administrateur ne détruit jamais le fichier.
3. **Supprimer définitivement** : seule une personne ayant le rôle `developer` peut appeler l'endpoint dédié. Cette opération supprime le BLOB et la fiche D1, et ajoute un événement d'audit.

Une photo avec `developer_review_required = 1` ne peut pas être republiée par un administrateur. Un développeur peut la contrôler, la republier si le retrait était une erreur, ou la supprimer définitivement.

La publication exige toujours une confirmation de consentement, un texte alternatif descriptif et une date de publication. Le retrait conserve la preuve de consentement afin de permettre la républication après vérification. Si le consentement est invalide ou retiré, le développeur doit modifier explicitement son état avant toute publication.

## Stockage provisoire D1-BLOB

- Les JPEG optimisés sont stockés dans `photos.image_blob`.
- Les nouveaux uploads sont toujours créés en brouillon.
- Les routes publiques servent uniquement les photos `published` avec consentement confirmé et texte alternatif.
- Les fichiers ne doivent pas contenir d'informations personnelles identifiantes sur les enfants.
- L'identifiant photo est immuable et le journal d'audit est append-only.

D1 limite la taille d'un BLOB/ligne à 2 000 000 octets. Le pipeline limite les dérivés à moins de 500 000 octets. D1 est une solution temporaire de petite galerie, pas un stockage objet. Une migration vers R2 sera préférable à plus grande échelle.

## Tests

```sh
python3 tests/test_d1_schema.py
npm test
```

Les tests vérifient les deux rôles, la protection du compte développeur, l'immutabilité des identifiants, la conservation des photos retirées en brouillon, les prérequis de publication, les limites d'image et l'audit append-only.

## Déploiement

- D1 lié à Pages avec le binding `DB`.
- Aucun binding R2 n'est requis dans la version Plan B.
- Configurer `AUTH_RATE_LIMIT_PEPPER` comme secret Pages d'au moins 32 caractères aléatoires.
- Appliquer `migrations/0001_initial.sql` uniquement à une base D1 neuve. Pour le schéma existant inspecté (`admin_users`, son index et ses deux triggers), utiliser `migrations/0002_add_photo_admin.sql` après validation des tests de mise à niveau. Ne jamais rejouer `0001` sur cette base. `0002` préserve les objets `admin_users` existants et conserve la protection stricte des développeurs.
- Cloudflare Access / Zero Trust pourra être ajouté plus tard comme couche complémentaire sans remplacer l'authentification D1.


## Gestion des accès administrateurs — PR #8

- Le changement du mot de passe au premier accès n'est pas obligatoire.
- Chaque titulaire peut modifier volontairement son propre mot de passe dans son espace privé. La modification invalide ses sessions existantes et nécessite une nouvelle connexion.
- En cas de mot de passe oublié, l'utilisateur contacte le développeur. Depuis « Comptes administrateurs », le développeur définit un nouveau mot de passe pour le compte administrateur actif. Le système révoque immédiatement toutes les sessions de ce compte et inscrit l'action dans le journal D1.
- Le nouveau mot de passe est transmis au titulaire par un canal privé choisi par l'organisation. Aucun courriel automatique ni lien public de réinitialisation n'est utilisé dans cette version.
- Le développeur peut également révoquer toutes les sessions d'un administrateur sans changer son mot de passe.
- Les opérations de réinitialisation et de révocation sont contrôlées côté Pages Functions : un compte administrateur ne peut pas les appeler, même en modifiant l'interface.
- La désactivation d'un compte administrateur par le développeur révoque également toutes ses sessions.

## Suppression des comptes administrateurs

- Seul un compte `developer` peut supprimer un compte `admin`. Un compte `admin` ne peut ni supprimer ni désactiver d'autres comptes.
- Un développeur ne peut pas supprimer son propre compte depuis cette interface. Le schéma maintient les comptes développeur actifs et protège le dernier compte développeur actif contre la rétrogradation ou la suppression.
- La suppression d'un compte administrateur est une suppression logique irréversible : l'adresse e-mail est remplacée par une adresse technique `@invalid.invalid`, les données de mot de passe sont effacées, le compte est désactivé et toutes ses sessions sont révoquées.
- La ligne du compte est conservée comme tombstone afin de préserver les clés étrangères des photos et l'attribution des événements d'audit. L'adresse personnelle n'est plus affichée ; l'interface indique « Compte supprimé ».
- Chaque suppression ajoute un événement `admin_deleted` au journal append-only. La suppression ne détruit donc pas l'historique de responsabilité.
- La vérification du rôle est effectuée dans Pages Functions, pas seulement dans l'interface. La base protège séparément le dernier développeur actif.

## Migration additive 0002 — validation

La migration `0002_add_photo_admin.sql` est destinée exclusivement au schéma existant inspecté et fait l'objet d'un test SQLite distinct qui vérifie la conservation des objets `admin_users` et de la protection stricte des développeurs. Elle ne doit pas être exécutée sur D1 avant revue, CI verte et nouvelle vérification de l'inventaire.
