# Cloudflare Workers Argon2id/WASM benchmark

**Worker de test indépendant. Pas d'authentification de production.** Le code ne lit aucune donnée FSF et ne contacte aucune base. Il utilise un mot de passe synthétique fixe, crée un sel aléatoire, calcule un hash Argon2id et vérifie ce hash. Le hash et le sel ne sont jamais renvoyés.

## Profils immuables

- `owasp-46m` : 47 104 KiB, 1 itération, parallélisme 1.
- `owasp-19m` : 19 456 KiB, 2 itérations, parallélisme 1.
- `pbkdf2-100k` : PBKDF2-HMAC-SHA256 à 100 000 itérations, avec vecteur synthétique déterministe.
- `pbkdf2-310k-compat` : sonde synthétique à 310 000 itérations, identiques au paramètre actuellement utilisé par l'API Pages de la PR #15. Elle indique explicitement si le runtime accepte ce niveau ; elle ne touche à aucun compte ni hash réel.

## Architecture et WASM

- `src/core.js` contient les routes et la logique du benchmark ; il reçoit l'instance Argon2 en paramètre et peut être testé indépendamment.
- `src/worker.js` est le point d'entrée Cloudflare. Il importe `@phi-ag/argon2/argon2.wasm` en tant que module précompilé, vérifie son type, puis utilise `WebAssembly.instantiate(wasmModule)`.
- Le paquet utilisé est `@phi-ag/argon2@0.6.5`.
- Le build Wrangler émet le module WASM sous un nom haché `dist/*-argon2.wasm`. Le nom exact est conservé dans le bundle et l'archive ; il ne doit pas être renommé.

Aucun appel à `WebAssembly.compile`, `compileStreaming` ou `instantiateStreaming` n'est autorisé dans le bundle Worker. L'instanciation de production doit recevoir le module WASM importé, jamais un `ArrayBuffer` ou un tableau d'octets.

## Tests locaux

Prérequis : Node.js 22.24.0 ou version 22 compatible.

```sh
gzip -dc package-lock.json.gz > package-lock.json
npm ci
npm test
npm run test:entrypoint
npm run dry-run -- --outdir=dist
```

- `npm test` teste le cœur sous Node, y compris les paramètres extraits du hash PHC et les profils interdits.
- `npm run test:entrypoint` démarre le vrai point d'entrée avec le runtime local `workerd` par `wrangler dev --local`. Il vérifie l'import WASM, le démarrage du Worker et les routes sans lancer les calculs coûteux.
- Le dry-run vérifie le bundling, mais ne déploie rien.

Ces tests locaux ne prouvent pas les quotas CPU/mémoire du compte Cloudflare réel ni l'acceptation du Worker en production.

## Archive de transfert

Le dépôt conserve le lockfile versionné sous forme compressée (`package-lock.json.gz`) ; le workflow le restaure avant `npm ci`. L'archive distribuée contient le `package-lock.json` restauré et non le fichier compressé.

Le workflow GitHub Actions doit produire `fsf-auth-cloudflare-worker-handoff.zip`. L'archive contient :

- `dist/worker.js` : Worker bundlé ;
- `dist/<nom-haché>-argon2.wasm` : module WASM séparé, avec le nom précis référencé par le bundle ;
- `package.json` et `package-lock.json` : dépendances exactes et Wrangler 4.0.0 ;
- `wrangler.toml` et `wrangler.handoff.toml` ;
- `DEPLOY.ps1` et ce README ;
- `SHA256SUMS` : empreintes de chaque fichier requis.

Le workflow vérifie le manifeste après création et après extraction de l'archive. Il publie également un SHA-256 séparé de l'archive ZIP. Avant utilisation, vérifier le SHA-256 du ZIP fourni par GitHub Actions, extraire l'archive sans modifier les fichiers, puis exécuter `DEPLOY.ps1` pour vérifier chaque empreinte et l'environnement local.

## Déploiement local — uniquement après autorisation explicite

Après extraction de l'archive dans un dossier, ouvrir PowerShell dans `handoff` et exécuter d'abord le contrôle sans déploiement :

```powershell
.\DEPLOY.ps1
```

Cette commande vérifie les huit empreintes, confirme la présence d'un unique module WASM haché, installe les dépendances verrouillées avec `npm ci` et vérifie Wrangler 4.0.0. **Elle ne déploie rien.**

Le déploiement est une action distincte, uniquement après autorisation explicite du propriétaire :

```powershell
.\DEPLOY.ps1 -Deploy
```

Le script demande ensuite de saisir exactement `DEPLOY ISOLATED WORKER` avant d'exécuter Wrangler. Le fichier d'entrée vérifié et déployé est `dist/worker.js`, conformément à `wrangler.handoff.toml`.

La configuration est limitée à `workers.dev`, sans route personnalisée, domaine, binding ou accès Pages/D1. Le secret `AUTH_BENCH_TOKEN` n'est pas inclus dans l'archive ; sa création est une étape séparée qui nécessite une autorisation explicite.

## Routes

- `GET /healthz` : état du service, sans authentification.
- `POST /benchmark/pbkdf2-100k` : nécessite `Authorization: Bearer …`.
- `POST /benchmark/pbkdf2-310k-compat` : sonde de compatibilité isolée du paramètre PBKDF2 310 000 ; renvoie `supported`, `verified` et, en cas de refus du runtime, le nom générique de l'erreur.
- `POST /benchmark/argon2id?profile=owasp-46m` : nécessite le token.
- `POST /benchmark/argon2id?profile=owasp-19m` : nécessite le token.

Les endpoints de calcul refusent les corps HTTP et n'acceptent aucun mot de passe utilisateur. Les routes vérifient une liste blanche stricte ; les noms hérités de `Object.prototype` sont rejetés en 404.

Les temps renvoyés sont des temps muraux mesurés dans le code. Ils ne remplacent pas les métriques CPU, durée et mémoire observées dans Cloudflare Observability.
