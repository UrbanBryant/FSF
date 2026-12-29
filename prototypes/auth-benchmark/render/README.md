# Render Argon2id benchmark — prototype isolé

**Ce service n'est pas l'authentification FSF.** Il ne se connecte ni au site, ni à D1, ni aux comptes. Il calcule et vérifie uniquement une chaîne synthétique fixe.

## Profils mesurés

- `owasp-46m` : Argon2id, mémoire 47 104 KiB, 1 itération, parallélisme 1.
- `owasp-19m` : Argon2id, mémoire 19 456 KiB, 2 itérations, parallélisme 1.

Les routes utilisent une liste blanche stricte basée sur des propriétés propres ; `constructor`, `toString`, `__proto__` et `valueOf` sont rejetés en 404. Les fonctions directes de benchmark rejettent également ces noms.

## Tests locaux

Le lockfile npm est conservé dans le dépôt sous forme compressée (`package-lock.json.gz`). Le restaurer avant l'installation afin que `npm ci` utilise exactement les versions vérifiées.

Prérequis : Node.js 22.

```sh
gzip -dc package-lock.json.gz > package-lock.json
npm ci
npm test
AUTH_BENCH_TOKEN="un-token-local-de-test-de-40-caracteres-minimum" npm start
```

Santé : `GET /healthz`.

Benchmark :
```sh
curl -X POST "http://localhost:10000/benchmark/argon2id?profile=owasp-19m" \
  -H "Authorization: Bearer $AUTH_BENCH_TOKEN"
```

Ne jamais mettre le token dans l'URL. Le body n'est pas accepté. Aucun hash, sel ou mot de passe n'est renvoyé.

## Déploiement Render manuel, si autorisé séparément

- Type : Web Service.
- Dépôt : `UrbanBryant/FSF`.
- Branche : `feat/fsf-authentication-benchmarks`.
- Root Directory : `prototypes/auth-benchmark/render`.
- Runtime : Node.
- Node : 22.
- Build command : `npm ci --omit=dev --no-audit --no-fund`.
- Start command : `npm start`.
- Health check path : `/healthz`.
- Variable secrète : `AUTH_BENCH_TOKEN`, aléatoire, 40 caractères minimum.

Ne pas ajouter de variables D1 ou Cloudflare. Ne pas connecter le service à la base de production.

Le plan Render gratuit se met en veille ; il peut servir à une mesure exploratoire mais pas à l'authentification administrative de production. Ne pas sélectionner un service payant ni créer de dépense sans autorisation explicite du propriétaire.

## Lecture des mesures

La réponse inclut la durée murale hash/vérification, le CPU user/system, et le RSS du processus avant/après. Le RSS avant/après ne garantit pas de mesurer le pic mémoire interne pendant le calcul ; relever également les métriques mémoire du service Render. Répéter trois fois de façon séquentielle et consigner les résultats, sans envoyer plusieurs requêtes simultanément.

Le service ne journalise que les erreurs par classe et le profil. Ne jamais activer un middleware de journalisation des corps ou des en-têtes d'autorisation.
