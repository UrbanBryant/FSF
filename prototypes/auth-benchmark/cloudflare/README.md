# Cloudflare Workers Argon2id/WASM benchmark

**Worker de test indépendant. Pas d'authentification de production.** Le code ne lit aucune donnée FSF et ne contacte aucune base. Il utilise un mot de passe synthétique fixé dans le code, crée un sel aléatoire, calcule un hash Argon2id et vérifie ce hash. Le hash et le sel ne sont jamais renvoyés.

## Profils

- `owasp-46m` : 47 104 KiB, 1 itération, parallélisme 1.
- `owasp-19m` : 19 456 KiB, 2 itérations, parallélisme 1.
- `pbkdf2-100k` : PBKDF2-HMAC-SHA256 à 100 000 itérations, avec vecteur de test synthétique déterministe.

## Commandes locales

Node.js 22 ou supérieur :

```sh
npm install --no-package-lock
npm test
npm run dry-run
```

## Déploiement Cloudflare — Claude uniquement

Suivre le runbook [docs/CLAUDE_CLOUDFLARE_AUTH_BENCHMARK_RUNBOOK.md](../../../docs/CLAUDE_CLOUDFLARE_AUTH_BENCHMARK_RUNBOOK.md).

Le Worker doit être bundlé avec `wrangler` et déployé sous `workers.dev` uniquement, sous le nom `fsf-auth-argon2-benchmark`. Ajouter seulement un nouveau secret dédié `AUTH_BENCH_TOKEN` de 32 caractères aléatoires minimum.

Aucun binding, route personnalisée, domaine, secret FSF existant ou connexion Pages/D1 ne doit être configuré.

## Routes

- `GET /healthz` : état du service, sans authentification.
- `POST /benchmark/pbkdf2-100k` : nécessite `Authorization: Bearer …`.
- `POST /benchmark/argon2id?profile=owasp-46m` : nécessite le token.
- `POST /benchmark/argon2id?profile=owasp-19m` : nécessite le token.

Les endpoints de calcul refusent les corps HTTP et n'acceptent aucun mot de passe utilisateur. Ne pas transmettre de données de compte.

## Avertissement WASM

Le paquet `hash-wasm` s'appuie sur des modules WebAssembly. La documentation Cloudflare indique que le runtime Workers n'accepte que des modules précompilés dans `WebAssembly.instantiate()`. Le fait que le code passe sous Node.js ne garantit donc pas la compatibilité Workers.

Si le déploiement ou l'exécution échoue sur l'instanciation WASM, conserver l'erreur exacte et conclure « non compatible dans cette configuration ». Ne pas remplacer le profil par des paramètres plus faibles. L'absence de threading Workers et les limites de CPU/mémoire doivent également être prises en compte.

Les temps renvoyés sont des temps muraux mesurés dans le code. Ils ne remplacent pas les métriques CPU, durée et mémoire observées dans Cloudflare Observability.
