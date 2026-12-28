# Prototypes d'évaluation de l'authentification FSF

Ces deux applications servent uniquement à comparer le coût de dérivation de mots de passe synthétiques.

- `render/` : Argon2id via le module natif Node.js `argon2`.
- `cloudflare/` : Argon2id via WASM (`hash-wasm`) et un contrôle PBKDF2 100 000.

Aucune application n'est une authentification, une API de production, un serveur de session ou un outil de gestion de compte. Elles ne se connectent pas à D1 et n'acceptent aucun identifiant FSF.

## Réalisation des tests

Consulter :
- [Architecture et analyse](../../docs/AUTHENTICATION_ARCHITECTURE_PROPOSAL.md)
- [Runbook Claude — Cloudflare](../../docs/CLAUDE_CLOUDFLARE_AUTH_BENCHMARK_RUNBOOK.md)

Les tests utilisent une chaîne synthétique, sans relation avec un compte FSF. Les endpoints de benchmark sont protégés par un token de test distinct, qui doit être défini dans l'environnement d'exécution et jamais commité.

## Résultat attendu

Comparer le temps de hash et de vérification, le coût CPU, la mémoire, les erreurs d'exécution et les limites du plan réel. Une réussite sous Node.js n'est pas une preuve de compatibilité Workers. Une valeur de paramètre plus faible que les profils OWASP n'est pas une réussite acceptable.
