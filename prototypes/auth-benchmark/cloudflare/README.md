# Cloudflare Workers Argon2id/WASM benchmark

**Worker de test indépendant. Pas d'authentification de production.** Le code ne lit aucune donnée FSF et ne contacte aucune base. Il utilise un mot de passe synthétique fixé dans le code, crée un sel aléatoire, calcule un hash Argon2id et vérifie ce hash. Le hash et le sel ne sont jamais renvoyés.

## Profils immuables

- `owasp-46m` : 47 104 KiB, 1 itération, parallélisme 1.
- `owasp-19m` : 19 456 KiB, 2 itérations, parallélisme 1.
- `pbkdf2-100k` : PBKDF2-HMAC-SHA256 à 100 000 itérations, avec vecteur de test synthétique déterministe.

## Implémentation WASM

Le prototype utilise `@phi-ag/argon2@0.6.5`. Le binaire `argon2.wasm` est importé comme module WebAssembly précompilé par Wrangler, puis instancié à partir de l'objet `WebAssembly.Module`. Il ne doit exister aucun appel à `WebAssembly.compile`, `compileStreaming` ou à une instanciation depuis un `ArrayBuffer`/buffer.

## Tests locaux

Node.js 22 ou supérieur :

```sh
npm install --no-package-lock
npm test
npm run dry-run -- --outdir=dist
```

Le test Node utilise le drapeau expérimental WebAssembly Modules afin de charger le même module WASM séparé.

## Archive de transfert

Le workflow GitHub Actions doit produire une archive complète contenant :
- `dist/index.js` : Worker bundlé ;
- `dist/argon2.wasm` : module WASM séparé ;
- `wrangler.handoff.toml` : configuration isolée pour le déploiement local ;
- `DEPLOY.ps1` : commande PowerShell de déploiement.

Le fichier SHA-256 associé doit être vérifié avant toute utilisation. Ne pas reconstruire ni modifier les fichiers de l'archive avant la vérification.

## Déploiement local — uniquement après autorisation explicite

Après extraction de l'archive dans un dossier, ouvrir PowerShell dans ce dossier et exécuter :

```powershell
npx wrangler deploy --config .\wrangler.handoff.toml
```

La configuration est limitée à `workers.dev`, sans route personnalisée, domaine, binding ou accès Pages/D1. Le secret `AUTH_BENCH_TOKEN` n'est pas inclus dans l'archive. Sa création est une étape séparée et nécessite une autorisation explicite.

## Routes

- `GET /healthz` : état du service, sans authentification.
- `POST /benchmark/pbkdf2-100k` : nécessite `Authorization: Bearer …`.
- `POST /benchmark/argon2id?profile=owasp-46m` : nécessite le token.
- `POST /benchmark/argon2id?profile=owasp-19m` : nécessite le token.

Les endpoints de calcul refusent les corps HTTP et n'acceptent aucun mot de passe utilisateur. Ne pas transmettre de données de compte.

Les temps renvoyés sont des temps muraux mesurés dans le code. Ils ne remplacent pas les métriques CPU, durée et mémoire observées dans Cloudflare Observability.
