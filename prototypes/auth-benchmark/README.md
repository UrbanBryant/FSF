# Prototypes d'évaluation de l'authentification FSF

Ces deux applications servent uniquement à comparer le coût de dérivation de mots de passe synthétiques.

- `render/` : Argon2id via le module natif Node.js `argon2`.
- `cloudflare/` : Argon2id via le module WASM précompilé de `@phi-ag/argon2` et un contrôle PBKDF2 à 100 000 itérations.

Aucune application n'est une authentification, une API de production, un serveur de session ou un outil de gestion de compte. Elles ne se connectent pas à D1 et n'acceptent aucun identifiant FSF.

## Réalisation des tests

Les lockfiles npm des deux prototypes sont versionnés en fichiers gzip `package-lock.json.gz`. Restaurer le fichier localement avant `npm ci` avec `gzip -dc package-lock.json.gz > package-lock.json`. Le workflow CI exécute cette restauration automatiquement.

Consulter :
- [Architecture et analyse](../../docs/AUTHENTICATION_ARCHITECTURE_PROPOSAL.md)
- [Runbook Claude — Cloudflare](../../docs/CLAUDE_CLOUDFLARE_AUTH_BENCHMARK_RUNBOOK.md)

Les tests utilisent une chaîne synthétique, sans relation avec un compte FSF. Les endpoints de benchmark sont protégés par un token de test distinct, qui doit être défini dans l'environnement d'exécution et jamais commité.

## Résultat attendu

Comparer le temps de hash et de vérification, le coût CPU, la mémoire, les erreurs d'exécution et les limites du plan réel. Une réussite sous Node.js ou dans le runtime local workerd n'est pas une preuve de compatibilité ou de performance sur un Worker déployé. Une valeur de paramètre plus faible que les profils OWASP n'est pas une réussite acceptable.
