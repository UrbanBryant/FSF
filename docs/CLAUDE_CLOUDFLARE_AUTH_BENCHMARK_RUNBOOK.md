# Runbook Claude — benchmark authentification Cloudflare isolé

**Destinataire : Claude, disposant maintenant de l'accès au compte Cloudflare FSF.**  
**Branche de code :** `feat/fsf-authentication-benchmarks`  
**PR GitHub :** #16 — le code est préparé par ChatGPT ; Claude intervient uniquement sur le Worker de benchmark indépendant après autorisation distincte.  
**Worker souhaité :** `fsf-auth-argon2-benchmark`

Ce runbook demande uniquement des essais de compatibilité et de performance sur un Worker indépendant. Le dépôt Git et le code sont préparés par ChatGPT ; Claude intervient uniquement dans Cloudflare.

## 0. Interdictions absolues

Ne pas :
- modifier le projet Pages `fraternitesansfrontieresburundi` ;
- modifier les réglages de Production ou Preview du site ;
- modifier, remplacer ou consulter la valeur du secret existant `AUTH_RATE_LIMIT_PEPPER` ;
- modifier ou supprimer le binding D1 `DB` ;
- connecter le Worker de test à D1, R2, KV, Durable Objects, Queues, services ou variables de Production ;
- exécuter du SQL, créer un compte, modifier un compte, écrire dans `auth_attempts` ou `admin_sessions` ;
- tester le mot de passe réel du développeur, un sel réel, un hash réel ou un identifiant réel ;
- diminuer les paramètres Argon2id en cas de dépassement ;
- augmenter le plan, acheter un service ou activer une fonctionnalité payante sans autorisation du propriétaire ;
- créer une route, un domaine personnalisé ou une liaison avec le site FSF.

Si l'une de ces actions est nécessaire, arrêter et demander une instruction au propriétaire.

## 1. Obtenir et vérifier l'archive (Claude n'a pas besoin d'accéder à Git)

Télécharger l'artefact GitHub Actions **`fsf-auth-cloudflare-worker-handoff`** depuis la dernière exécution réussie du workflow **Authentication benchmark prototypes** associée à la PR #16.

L'artefact comporte `fsf-auth-cloudflare-worker-handoff.zip` et son fichier compagnon `.zip.sha256`. Avant extraction, vérifier le SHA-256 du ZIP avec le fichier compagnon. Ne pas continuer en cas d'écart.

Le ZIP contient le dossier `handoff/` avec `dist/worker.js`, le module séparé au nom haché exact `dist/*-argon2.wasm`, `package.json`, `package-lock.json`, `wrangler.toml`, `wrangler.handoff.toml`, `DEPLOY.ps1`, `README.md` et `SHA256SUMS`. Après extraction, ouvrir PowerShell dans le sous-dossier `handoff`. Ne renommer aucun fichier.

Le script `DEPLOY.ps1` vérifie le manifeste SHA-256 (huit fichiers), la présence d'un unique module WASM haché, la configuration isolée et la version verrouillée de Wrangler. **Sans paramètre, il s'arrête après vérification et ne déploie rien.** Il ne faut pas utiliser d'ancien artefact ou reconstruire les fichiers à la main. Le point d'entrée attendu est `dist/worker.js` (pas `dist/index.js`).

Si l'artefact n'apparaît pas, est incomplet ou si une empreinte ne correspond pas, ne pas improviser un Worker. Arrêter et transmettre le message d'erreur au propriétaire.

## 2. Créer un Worker indépendant

Le déploiement n'est permis qu'après une instruction explicite du propriétaire, distincte de la correction de la PR. Après validation des empreintes, le propriétaire peut lancer `.\DEPLOY.ps1 -Deploy` ; le script demande alors la confirmation textuelle exacte `DEPLOY ISOLATED WORKER`. Sans cette option et cette confirmation, aucun déploiement ne doit avoir lieu. Utiliser uniquement `wrangler.handoff.toml` dans l'archive ; il pointe vers `dist/worker.js`, désactive le bundling et recherche les modules additionnels déjà compilés. Ne pas réutiliser le `wrangler.toml` de développement.

Nom : `fsf-auth-argon2-benchmark`.

Le Worker doit être isolé :
- `workers.dev` uniquement ;
- aucune route ni domaine personnalisé ;
- aucun binding ;
- aucune variable, sauf un nouveau secret dédié `AUTH_BENCH_TOKEN` ;
- aucune connexion au projet Pages ni à la base D1 ;
- ne pas réutiliser un secret déjà utilisé par FSF.

Le bundle doit être utilisé tel qu'il a été généré et dont les empreintes ont été vérifiées. Ne pas copier uniquement le fichier source ni renommer le fichier WASM. Si le module échoue à cause de `WebAssembly.instantiate`, capturer l'erreur exacte et arrêter ; ne pas contourner la limite en diminuant Argon2.

## 3. Secret dédié de benchmark

Créer un nouveau secret `AUTH_BENCH_TOKEN` de 32 caractères aléatoires minimum, dans les secrets du Worker de test uniquement.

Ne jamais :
- écrire sa valeur dans Git ;
- la transmettre dans un message ou un journal ;
- la mettre dans un paramètre URL ;
- la confondre avec `AUTH_RATE_LIMIT_PEPPER`.

Le endpoint `GET /healthz` ne nécessite pas de secret et ne renvoie que l'état du prototype. Les endpoints de calcul exigent `Authorization: Bearer <AUTH_BENCH_TOKEN>`.

## 4. Vérifications sans authentification

Après un déploiement explicitement autorisé, faire uniquement :
- `GET /healthz` → réponse attendue HTTP 200 et `{"ok":true,"service":"fsf-auth-benchmark"}`.
- Vérifier dans la page du Worker qu'aucun binding n'est présent et que le nom correspond au Worker de test.

Ne pas envoyer de requête de connexion au site public FSF.

## 5. Tests protégés à effectuer

Exécuter une requête à la fois, avec le token dédié, sur les chemins :

1. `POST /benchmark/pbkdf2-310k-compat` — sonde synthétique du paramètre PBKDF2 310 000 actuellement utilisé par l'API Pages de la PR #15. Relever explicitement `supported`, `verified` et `error_name`.
2. `POST /benchmark/pbkdf2-100k` — contrôle PBKDF2 100 000.
3. `POST /benchmark/argon2id?profile=owasp-46m` — Argon2id 47 104 KiB, 1 itération, parallélisme 1.
4. `POST /benchmark/argon2id?profile=owasp-19m` — Argon2id 19 456 KiB, 2 itérations, parallélisme 1.

La sonde 310 000 utilise uniquement le mot de passe synthétique du prototype et un vecteur déterministe. Elle ne lit ni ne modifie les identifiants, sels ou hashes de D1. Si le runtime refuse ce nombre d'itérations, ne pas tenter de contourner la limite ; transmettre le résultat au propriétaire avant toute modification de l'API Pages.

Chaque requête utilise uniquement une valeur synthétique fixe codée dans le prototype et jamais un mot de passe du site. Le service calcule un hash, vérifie le mot de passe synthétique contre ce hash et renvoie les mesures ; il ne retourne aucun hash.

Répéter chaque requête trois fois, séquentiellement, uniquement si le premier essai ne déclenche pas d'erreur, de dépassement CPU ou de consommation mémoire excessive. Laisser l'isolate se stabiliser entre les essais.

## 6. Mesures à relever

Pour chaque profil et chaque essai, relever :
- date et heure UTC ;
- nom et version/runtime du Worker ;
- plan Cloudflare réel et limite CPU effective ;
- statut HTTP ;
- `hash_ms`, `verify_ms`, `total_ms` retournés par le Worker ;
- temps CPU, durée totale et mémoire observés dans Cloudflare Logs/Observability ;
- réponse correcte `verified:true` ;
- éventuelle erreur `NotSupportedError`, `WebAssembly.compile/instantiate`, CPU, mémoire ou Error 1102.

Ne pas assimiler le temps mural retourné par le code à la mesure CPU Cloudflare. Les deux mesures doivent être rapportées séparément.

Si le plan Free interrompt les profils Argon2 OWASP, conclure que cette option ne passe pas sur le plan actuel. Ne pas réduire les paramètres pour obtenir artificiellement un succès.

## 7. Résultat à transmettre au propriétaire

Fournir un tableau avec les trois essais de chaque profil, les erreurs et les mesures réelles. Confirmer explicitement :
- que le Worker est indépendant et n'a aucun binding ;
- que le projet Pages n'a pas été modifié ;
- que D1 n'a pas été interrogée ni écrite ;
- qu'aucun secret existant n'a été modifié ;
- qu'aucun mot de passe ou compte réel n'a servi aux tests ;
- qu'aucune option payante n'a été activée.

Si une tâche n'est pas réalisable via le Dashboard sans toucher à la configuration existante, arrêter et décrire le blocage.

## 8. Suppression éventuelle du Worker de test

Ne pas supprimer le Worker automatiquement à la fin. Le laisser isolé en attente de revue, ou demander l'accord du propriétaire avant suppression.
