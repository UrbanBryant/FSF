# Fondation D1 — administration photo FSF Burundi

Cette étape prépare uniquement le schéma de données. Elle ne crée aucune ressource Cloudflare et n'expose aucune API ou interface d'administration.

## Rôles

- Un seul compte `primary_admin` : gestion complète des comptes et des paramètres.
- Jusqu'à trois comptes `technical_admin` : gestion des photos uniquement.
- Les limites sont également imposées par des triggers SQL, pas seulement par l'interface.
- Le compte principal ne peut pas être désactivé ou rétrogradé par les opérations ordinaires ; toute récupération doit suivre une procédure distincte et contrôlée.
- Les comptes sont désactivés, jamais supprimés, afin de préserver l'attribution de l'historique.
- Les comptes photo sont créés en brouillon uniquement. La publication est une action séparée, avec consentement, texte alternatif et date de publication.
- Les identifiants des photos sont immuables et le journal d'audit est append-only : les corrections sont ajoutées comme de nouveaux événements.
- Les administrateurs techniques peuvent gérer les photos, mais pas créer ou gérer des comptes, modifier les rôles, gérer les secrets ou changer les paramètres de sécurité.
- Les relations des photos et du journal d'audit utilisent l'identifiant stable `admin_users.id`, jamais l'adresse e-mail, qui peut changer. L'index `admin_users_role_active` soutient les contrôles de rôle côté serveur.
- Les événements `admin_created` et `admin_disabled` doivent identifier aussi le compte cible (`target_admin_id`), en plus de l'administrateur auteur (`actor_id`). Les comptes désactivés restent présents pour conserver cette attribution.
- L'adresse du compte principal n'est volontairement pas inscrite dans le dépôt. Elle sera injectée lors de l'initialisation sécurisée de la base.

## Photos et protection des enfants

- Le bucket R2 devra rester privé.
- Une photo est créée en brouillon.
- La publication exige `consent_confirmed = 1` et un texte alternatif descriptif.
- Ne pas stocker de noms d'enfants, dossiers individuels, données médicales ou adresses précises.
- Les légendes sont limitées à 500 caractères et les textes alternatifs à 300 caractères.
- Les originaux et leurs dérivés seront identifiés par une clé R2 opaque, sans donnée personnelle.
- Les métadonnées D1 n'acceptent que le JPEG optimisé : type MIME `image/jpeg`, taille strictement inférieure à 500 000 octets et largeur comprise entre 1 et 1 200 pixels et une surface maximale de 12 mégapixels.
- Avant l'insertion D1, l'API devra vérifier le fichier réellement reçu et les métadonnées réelles de l'objet R2 ; elle ne doit pas faire confiance aux valeurs annoncées par le navigateur.

La confirmation de consentement dans la base est une trace de contrôle, pas un remplacement du formulaire ou de la preuve de consentement conservée par l'organisation selon ses règles internes.

Le parcours de compression automatique et les critères de réception des images sont définis dans [PHOTO_UPLOAD_REQUIREMENTS.md](PHOTO_UPLOAD_REQUIREMENTS.md). Ils constituent des exigences de la future interface ; le schéma D1 de ce PR ne les implémente pas.

## Suppression

D1 et R2 ne partagent pas de transaction atomique. L'API de suppression devra donc :
1. vérifier le JWT Cloudflare Access et le rôle côté serveur ;
2. récupérer la clé R2 liée à l'identifiant de photo ;
3. supprimer l'objet R2 ;
4. supprimer la ligne photo et enregistrer le résultat dans le journal ;
5. si la suppression R2 échoue, conserver la ligne D1 et signaler explicitement l'échec.

Ne jamais supprimer la ligne D1 avant d'avoir confirmé la suppression de l'objet R2.

## Exécuter les tests

Avec Python 3 :

```sh
python3 tests/test_d1_schema.py
```

Les tests utilisent SQLite localement, sans compte Cloudflare et sans données personnelles réelles. Ils couvrent aussi l'index de rôles, les références par identifiant stable et la modification d'une adresse e-mail sans rupture des relations historiques.

## À faire avant l'API

- Créer la base D1 de production et de prévisualisation.
- Créer un bucket R2 privé.
- Protéger `/admin/*` par Cloudflare Access avant même de servir le HTML, et protéger toutes les routes API d'administration, lecture comprise.
- Vérifier chaque JWT Cloudflare Access côté serveur (signature, issuer, audience, expiration et claims attendus) sur chaque requête protégée.
- Recontrôler le rôle D1 à chaque requête, y compris les lectures ; ne jamais se fier à un rôle envoyé par le navigateur. Un JWT bearer ne doit pas être considéré comme à usage unique ou anti-rejeu ; sa durée de validité et la révocation doivent être traitées explicitement.
- Initialiser les comptes par procédure sécurisée, sans adresse e-mail ou secret dans Git.
