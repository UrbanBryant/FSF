$ErrorActionPreference = "Stop"

if (-not (Test-Path ".\dist\index.js")) {
  throw "Missing dist/index.js. Extract the complete verified handoff archive first."
}
if (-not (Test-Path ".\dist\argon2.wasm")) {
  throw "Missing dist/argon2.wasm. The precompiled WASM module is required."
}

Write-Host "Deploying only the isolated workers.dev benchmark Worker."
Write-Host "This command does not create AUTH_BENCH_TOKEN."
npx wrangler deploy --config .\wrangler.handoff.toml
