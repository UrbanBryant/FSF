# FSF Burundi — étude d'architecture de l'authentification

**Statut : étude et prototypes uniquement — non destinée à la production.**  
**Branche :** `feat/fsf-authentication-benchmarks`  
**Périmètre :** comparaison Render + Argon2id, Cloudflare Workers + Argon2id/WASM et sondes PBKDF2 synthétiques à 100 000 et 310 000 itérations.

Aucune modification de la base D1, des secrets, des paramètres Cloudflare ou de l'authentification en production n'est incluse dans cette branche.

## 1. Point de départ vérifié dans Git

- `main` au moment de l'étude : `b2cf94ec5dc247f8f3f7a5e9b80f7e0c451553c5`.
- PR #8 : brouillon, branche `fix/fsf-password-auth-d1-photo-storage`, tête `860acece20c19d834d7abe8d732ae9d5a8684d04`, statut GitHub non mergeable.
- PR #15 : brouillon, branche `fix/fsf-admin-api-production`, tête `9931089585f566c10b57367a50ea587e466f6060` au 29 décembre 2026.
- Le code PR #15 utilise encore PBKDF2-HMAC-SHA256 avec 310 000 itérations dans `lib/pages-functions/auth.js` et son hash factice dans `functions/api/auth/login.js`.
- Le dernier commit `77b05cc` ne modifie que `tests/test_auth.mjs`. Les modifications diagnostiques du login sont présentes dans des commits antérieurs de PR #15.

Le rapport Claude attribuait le 401 à un refus PBKDF2 du runtime Workers au-delà de 100 000 itérations, masqué par le traitement d'erreur. **Cette hypothèse n'est pas reproduite par la sonde actuelle :** sous le workerd local fourni par Wrangler 4.0.0 verrouillé, la dérivation PBKDF2-HMAC-SHA256 à 310 000 itérations réussit et le vecteur synthétique est vérifié (`supported:true`, `verified:true`). Cette observation locale contredit le diagnostic rapporté, mais ne prouve pas encore le comportement du runtime Cloudflare distant ni celui du déploiement Pages exact. Il faut confronter le runtime et les logs réels avant de modifier le paramètre de production.

## 2. Option A — Render comme service de dérivation cryptographique

### Architecture cible proposée

1. Le navigateur transmet ses identifiants uniquement à une Pages Function FSF via HTTPS.
2. La Pages Function normalise l'adresse, consulte D1 et récupère le compte actif.
3. La Pages Function transmet au service Render, par HTTPS serveur-à-serveur, le mot de passe candidat et l'enregistrement cryptographique du compte. Le mot de passe ne figure jamais dans l'URL, les journaux ou une réponse au navigateur.
4. Le service Render vérifie la preuve avec Argon2id ou, pendant une migration, vérifie un ancien PBKDF2 avec les primitives cryptographiques de Node.js.
5. À la première connexion valide d'un ancien compte, Render peut dériver un nouveau hash Argon2id et le renvoyer à la Pages Function pour stockage dans une nouvelle colonne D1.
6. La Pages Function conserve la responsabilité des rôles, des sessions D1, du cookie de session, des autorisations et de la limitation des tentatives.

Render ne reçoit **aucun accès direct à D1** dans cette conception. Les données D1 restent sous le contrôle des Pages Functions. Le navigateur ne communique jamais directement avec Render.

### Paramètres de référence Argon2id

Les profils proposés pour les mesures sont ceux de la fiche OWASP Password Storage Cheat Sheet :
- profil A : mémoire 46  MiB (47 104 KiB), 1 itération, parallélisme 1 ;
- profil B : mémoire 19 MiB (19 456 KiB), 2 itérations, parallélisme 1.

Ces profils sont des points de départ minimaux de référence, pas une garantie de sécurité ou de performance pour le matériel final. Il faudra mesurer le coût CPU, la mémoire et la latence sur le service Render effectivement choisi. Toute augmentation de paramètres sera décidée à partir des mesures.

### Migration des comptes sans changement de mot de passe

Une migration progressive est préférable à une réinitialisation générale :
- ajouter par migration D1 versionnée une colonne nullable dédiée au hash Argon2id, après inspection du vrai schéma ;
- continuer de reconnaître les anciens comptes PBKDF2 uniquement pendant la période de migration ;
- après une connexion PBKDF2 réussie, calculer un hash Argon2id côté Render et enregistrer ce hash dans D1 ;
- lors des connexions suivantes, donner priorité au hash Argon2id ;
- retirer les colonnes et le chemin PBKDF2 uniquement après vérification que tous les comptes actifs ont migré et après validation de restauration.

La migration SQL, la modification des comptes et toute écriture D1 nécessitent une autorisation explicite distincte. Ce dépôt ne contient aucun SQL d'écriture ciblant la base active.

### Protection entre Cloudflare et Render

- URL HTTPS uniquement.
- Secret de service distinct du pepper de limitation des tentatives ; secret long et aléatoire, enregistré uniquement comme secret Cloudflare et variable d'environnement Render.
- Authentification de service sur chaque requête, vérification stricte du schéma JSON et limitation de taille.
- Le service doit rejeter les requêtes non authentifiées, les méthodes et chemins inconnus et les paramètres cryptographiques en dehors d'une liste autorisée.
- Ne jamais journaliser le mot de passe, le hash, le sel, le cookie, le token de service ou le corps de requête.
- CORS désactivé : aucune origine navigateur n'est nécessaire.
- Les endpoints de connexion ne doivent pas retourner au navigateur la raison interne d'un échec cryptographique.
- Les secrets de service ne sont pas `AUTH_RATE_LIMIT_PEPPER` et ne doivent jamais être réutilisés entre environnements.

Une clé partagée Bearer sur TLS est une protection minimale pour le prototype. Avant production, préférer une signature HMAC du corps avec horodatage et identifiant de requête, et évaluer la protection contre le rejeu, la rotation des clés et les quotas.

### Disponibilité et coût

Un Render Web Service gratuit se met en veille après une période d'inactivité et peut mettre environ une minute à redémarrer. Il ne convient donc pas comme unique service d'authentification pour une administration de production. Le prototype Render de cette branche sert uniquement à mesurer Argon2id ; ne pas le connecter au site.

Un service de production devra utiliser une instance toujours active, une surveillance, des sauvegardes et une politique d'exploitation adaptée. Le coût doit être confirmé dans le tableau de bord avant création.

**Avis :** meilleure architecture cible à étudier si les mesures confirment la viabilité d'un service Render toujours actif.

## 3. Option B — Argon2id/WASM dans Cloudflare Workers

Le prototype dans `prototypes/auth-benchmark/cloudflare/` utilise `@phi-ag/argon2@0.6.5`. Son code est séparé :
- `src/core.js` reçoit l'instance Argon2 et contient la logique de routes et de benchmark ;
- `src/worker.js` est le point d'entrée Cloudflare : il importe le WASM comme un `WebAssembly.Module` précompilé et l'instancie par `WebAssembly.instantiate(wasmModule)` ;
- les tests Node vérifient les paramètres réellement encodés dans le hash PHC (Argon2id, version 1.3, mémoire, itérations et parallélisme), et les profils non autorisés ;
- un test distinct lance l'entrée réelle avec `wrangler dev --local` et workerd, vérifie le chargement WASM, les routes protégées, PBKDF2 100 000 et une sonde PBKDF2 310 000 avec vecteur déterministe ;
- le dry-run Wrangler doit produire `dist/worker.js` et un unique fichier `dist/*-argon2.wasm` au nom haché référencé par le bundle.

Le workflow utilise des dépendances verrouillées par `package-lock.json`, vérifie les appels WASM interdits et produit une archive autonome avec un manifeste `SHA256SUMS`. Le script PowerShell vérifie les empreintes et la configuration isolée avant toute commande de déploiement.

Le test local a accepté PBKDF2 à 310 000 itérations, mais ne prouve pas les quotas CPU/mémoire du compte Cloudflare réel, ni l'acceptation du Worker déployé. Un essai sur un Worker indépendant reste nécessaire pour confirmer le runtime effectif, le CPU, la mémoire et les trois sondes PBKDF2/Argon2. Aucun déploiement n'est autorisé par la seule présence de cette PR.

La PR #15 dispose maintenant d'un test d'intégration Pages Functions séparé, exécuté sous Wrangler 4.0.0/workerd avec D1 local : migrations 0001/0002, compte développeur synthétique, connexion, Origin/CSRF, cookie sécurisé, session, API photos/galerie, changement de mot de passe, révocation, reconnexion et déconnexion passent. Cela confirme le câblage du code Pages local, pas encore les bindings et secrets du projet Cloudflare distant.

Contraintes à vérifier :
- la limite CPU par invocation dépend du plan Cloudflare ; l'opérateur doit confirmer le plan et les limites applicables ;
- le point d'entrée importe un module WASM précompilé et l'instancie directement ;
- le profil de 46 MiB peut consommer une part importante de la mémoire disponible dans un isolate ;
- Node, workerd local et le dry-run ne prouvent pas les performances du compte Cloudflare déployé.

L'opérateur doit suivre le runbook `docs/CLAUDE_CLOUDFLARE_AUTH_BENCHMARK_RUNBOOK.md`. Aucun binding D1, R2, KV, service, domaine FSF ni secret de production ne doit être attaché.

**Avis :** alternative possible si le Worker passe les tests réels de compatibilité WASM, CPU, mémoire et latence sans paramètres affaiblis.

## 4. Option C — dépannage PBKDF2 à 100 000 itérations

Cette option n'est pas une cible de sécurité durable et **ne doit pas être retenue sur la seule base du rapport initial** : la sonde workerd locale accepte 310 000 itérations.

100 000 ne doit être envisagé que si le runtime Cloudflare distant exact refuse réellement 310 000 et si un dépannage immédiat est indispensable, après preuve par logs et décision du propriétaire. OWASP recommande actuellement 600 000 itérations pour PBKDF2-HMAC-SHA256. Passer à 100 000 réduit donc sensiblement le coût imposé à un attaquant qui obtiendrait les hashes.

Toute mise en œuvre devrait aligner en une seule livraison :
- vérification de connexion ;
- hash factice pour les comptes inexistants ;
- création et réinitialisation de compte ;
- changement de mot de passe ;
- générateur local ;
- tests et valeurs de `password_iterations` ;
- politique de migration et date d'expiration de la mesure temporaire.

Il est dangereux de changer uniquement la constante du login ou de conserver des valeurs différentes entre la création et la vérification. Le recalcul du sel et du hash d'un compte actif implique une écriture D1 qui exige une approbation explicite.

Mesures compensatoires nécessaires : phrase de passe longue, pepper indépendant conservé dans un secret serveur, limitation des tentatives renforcée, journalisation non sensible, protection des API et revue de la session. Elles ne compensent pas complètement la réduction des itérations.

**Avis :** solution de dernier recours, limitée dans le temps, uniquement si les deux options robustes ne sont pas immédiatement déployables et après décision du propriétaire.

## 5. Comparaison

| Critère | Render + Argon2id | Workers + Argon2id/WASM | PBKDF2 100k |
|---|---|---|---|
| Niveau cryptographique cible | Élevé, paramètres mesurés | Élevé si paramètres OWASP mesurés | Réduit |
| Compatibilité runtime | Dérivation hors Workers | 310k accepté en workerd local ; Cloudflare distant à confirmer | À envisager seulement si le runtime distant refuse 310k |
| D1 | Peut rester sous contrôle Pages | Reste sous contrôle Pages | Mise à jour du compte requise |
| Dépendance | Service Render toujours actif en production | Cloudflare seulement | Cloudflare seulement |
| Complexité | Moyenne à élevée | Élevée | Faible à moyenne |
| Décision actuelle | Priorité à l'étude | Alternative | Secours uniquement |

## 6. Contrôles communs avant toute mise en production

- Le chemin complet de l'administration doit être testé : connexion, déconnexion, expiration, révocation, rôles, changement et réinitialisation de mot de passe.
- Chaque opération privilégiée doit être autorisée côté serveur. Cacher les boutons ou la page HTML n'est pas une autorisation.
- Les API d'administration doivent refuser toute session absente, expirée, révoquée ou désactivée.
- Le formulaire public de connexion peut rester accessible ; la protection des pages d'administration doit être conçue sans bloquer le formulaire.
- Vérifier CORS, CSRF, cookie `HttpOnly; Secure; SameSite=Strict`, Origin et Fetch Metadata.
- Le rate limit par IP seul n'est pas suffisant ; combiner empreinte de compte, adresse IP, fenêtre temporelle, temporisation et surveillance.
- Les erreurs internes ne doivent pas distinguer compte inconnu, mauvais mot de passe ou erreur de dérivation côté client.
- Tester les tentatives simultanées et les dépassements CPU/mémoire.
- Revoir la politique de journalisation pour qu'aucun mot de passe, hash, sel, token ou cookie ne soit enregistré.

## 7. Décision et étapes

1. Exécuter les benchmarks isolés Render et Cloudflare sans compte réel.
2. Comparer les mesures et la disponibilité/coût des plans.
3. Choisir l'architecture principale ; ne pas adopter 100k par défaut.
4. Concevoir la migration D1 et les sessions après validation.
5. Préparer une PR de production séparée, avec migration progressive et tests d'intégration.
6. Ne fusionner qu'après revue du propriétaire et recette Cloudflare.

## Références techniques

- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare Workers WebAssembly](https://developers.cloudflare.com/workers/runtime-apis/webassembly/)
- [Discussion technique workerd sur la limite PBKDF2](https://github.com/cloudflare/workerd/issues/1346)
- [Render Web Services](https://render.com/docs/web-services)
- [Limites des services gratuits Render](https://render.com/docs/free)
- [@phi-ag/argon2](https://github.com/phi-ag/argon2)
- [node-argon2](https://www.npmjs.com/package/argon2)
