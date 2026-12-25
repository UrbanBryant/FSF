# Fondation D1 — administration photo FSF Burundi

Ce document décrit le schéma initial et son extension pour l'administration intégrée à Cloudflare Pages. Les instructions anciennes qui mentionnaient Access/JWT ou R2 sont remplacées par l'architecture de la migration 0002.

## Rôles

Deux rôles sont utilisés :

- Un compte Développeur : identifiant interne primary_admin, responsable du contrôle final et seul rôle autorisé à désactiver un Administrateur ou à supprimer définitivement une photo.
- Jusqu'à trois comptes Administrateur : identifiant interne technical_admin. Ils peuvent gérer les photos, créer des comptes Administrateur et renouveler le code d'un autre Administrateur ou leur propre code, mais ne peuvent désactiver aucun compte.
- Le compte Développeur ne peut pas être désactivé ou rétrogradé par les opérations ordinaires.
- Les comptes sont désactivés, jamais supprimés, afin de préserver l'attribution de l'historique.
- Les photos sont créées en brouillon. La publication exige un consentement confirmé et un texte alternatif descriptif.
- Les identifiants des photos sont immuables et le journal d'audit est append-only.
- Les relations des photos et du journal d'audit utilisent l'identifiant stable admin_users.id, jamais l'adresse e-mail, qui peut changer.
- Les événements admin_created et admin_disabled identifient le compte cible (target_admin_id), en plus de l'administrateur auteur (actor_id).
- L'adresse du Développeur et les codes d'accès ne sont jamais inscrits dans le dépôt.

## Authentification et sessions

Cloudflare Access / Zero Trust n'est pas requis.

Le compte Développeur est initialisé à l'aide d'un secret temporaire FSF_BOOTSTRAP_TOKEN défini dans les secrets Cloudflare Pages. Le serveur génère ensuite un code d'accès aléatoire de 256 bits. Chaque compte Administrateur reçoit également un code aléatoire unique.

D1 ne conserve que les empreintes SHA-256 des codes et des jetons de session ; les codes en clair sont présentés une seule fois lors de leur création ou renouvellement. Les sessions utilisent un cookie Secure, HttpOnly, SameSite=Strict, avec une durée maximale de 12 heures et une révocation serveur.

Les formulaires de connexion et d'initialisation vérifient l'origine de la requête et appliquent une limite de taille. Les tentatives de connexion sont limitées par adresse IP, dont seule l'empreinte est conservée. La désactivation d'un compte révoque ses sessions.

## Photos et protection des enfants

- Les photos optimisées sont stockées dans une colonne BLOB de la table D1 photos, pas dans Git et pas dans R2.
- La ligne D1 demeure la seule source d'autorité sur le statut d'une photo.
- Une photo est créée en brouillon.
- La publication exige consent_confirmed = 1 et un texte alternatif descriptif.
- Les photos developer_only = 1 sont invisibles à la galerie publique et aux comptes Administrateur ; seul le Développeur peut les consulter.
- Le retrait par un Administrateur marque la photo comme brouillon privé pour revue par le Développeur ; le BLOB est conservé.
- Le Développeur décide de republier après nouvelle vérification du consentement ou de supprimer définitivement le BLOB et sa ligne courante.
- Ne pas stocker de noms d'enfants, dossiers individuels, données médicales ou adresses précises.
- Les légendes sont limitées à 500 caractères et les textes alternatifs à 300 caractères.
- Le serveur n'accepte que le JPEG optimisé : taille strictement inférieure à 500 000 octets, largeur comprise entre 1 et 1 200 pixels et surface maximale de 12 mégapixels.
- Le serveur décode et réencode le JPEG avant le stockage ; il ne fait pas confiance aux dimensions annoncées par le navigateur.

La confirmation de consentement dans la base est une trace de contrôle, pas un remplacement de la preuve de consentement conservée par l'organisation selon ses règles internes.

Les exigences de compression et de réception sont définies dans PHOTO_UPLOAD_REQUIREMENTS.md. HEIC/HEIF reste refusé tant qu'une bibliothèque adaptée n'a pas été intégrée et testée sur de vrais appareils.

## Migrations

Appliquer dans l'ordre :

1. migrations/0001_initial.sql
2. migrations/0002_auth_sessions_and_d1_photo_blobs.sql

La migration 0002 ajoute les colonnes d'empreinte de code et de connexion, la table des sessions, la table de limitation de connexion et la colonne image_bytes BLOB à photos. Elle étend les actions d'audit tout en conservant les événements existants.

**Important :** la migration 0002 n'importe pas des images qui seraient déjà dans un bucket R2. Si des photos ont été téléversées dans une version antérieure, leurs BLOB doivent être copiés et vérifiés séparément avant la bascule. Ne pas considérer une ancienne object_key comme le fichier photo lui-même.

## Limites de stockage

D1 impose une limite de 2 Mo par valeur BLOB/ligne. Le plafond FSF de moins de 500 Ko par photo laisse une marge sous cette limite. Le quota gratuit D1 est limité et cette solution convient à une galerie d'organisation de taille modérée, pas à une photothèque de volume massif.

Prévoir des exports et sauvegardes réguliers. La suppression d'une photo dans l'application la retire immédiatement de la table active et de la galerie publique. Les mécanismes de restauration et snapshots de D1 peuvent cependant conserver temporairement des versions antérieures : ne pas présenter la suppression de l'application comme une destruction instantanée des sauvegardes du fournisseur.

## Exécuter les tests

Avec Python 3 :

- python3 tests/test_d1_schema.py : vérifie le schéma initial.
- python3 tests/test_d1_migration.py : vérifie l'extension D1, les BLOB, les sessions et l'immutabilité du journal.

Les tests utilisent SQLite localement, sans compte Cloudflare et sans données personnelles réelles.

## Avant production

- Créer la base D1 et attacher le binding DB au projet Pages.
- Déployer la migration 0001 puis 0002.
- Ajouter temporairement FSF_BOOTSTRAP_TOKEN comme secret Pages, initialiser le Développeur puis supprimer ce secret.
- Tester les connexions, les sessions révoquées, les autorisations des deux rôles et les limites de comptes.
- Vérifier la galerie et confirmer que les brouillons et photos developer_only ne sont jamais accessibles publiquement.
- Tester les photos Android, les orientations EXIF 6 et 8, un original de plus de 4 Mo, et les fichiers corrompus.
- Vérifier le CPU réel des fonctions Pages sur le forfait déployé : les tests de compilation WASM ne remplacent pas les essais réels avec des images de grande résolution.
- Ne pas activer l'administration en production avant cette recette.

La confidentialité du dépôt Git ne protège pas à elle seule l'application déployée : le site public reste public, tandis que l'administration est protégée par ses propres sessions et contrôles D1.
