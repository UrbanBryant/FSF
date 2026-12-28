$ErrorActionPreference = "Stop"

function Stop-WithError([string]$Message) {
  throw $Message
}

$requiredFiles = @(
  ".\dist\index.js",
  ".\package.json",
  ".\package-lock.json",
  ".\wrangler.toml",
  ".\wrangler.handoff.toml",
  ".\README.md",
  ".\SHA256SUMS"
)

foreach ($file in $requiredFiles) {
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
    Stop-WithError "Missing required handoff file: $file"
  }
}

$wasmFiles = @(Get-ChildItem -LiteralPath ".\dist" -File -Filter "*-argon2.wasm" |
  Where-Object { $_.Length -gt 0 })
if ($wasmFiles.Count -ne 1) {
  Stop-WithError "Expected exactly one non-empty dist/*-argon2.wasm module; found $($wasmFiles.Count)."
}

$manifestLines = Get-Content -LiteralPath ".\SHA256SUMS"
if (-not $manifestLines -or $manifestLines.Count -lt 7) {
  Stop-WithError "SHA256SUMS is missing or incomplete."
}

$verifiedPaths = @{}
foreach ($line in $manifestLines) {
  if ($line -notmatch '^([A-Fa-f0-9]{64})\s+\*?(.+)$') {
    Stop-WithError "Invalid SHA256SUMS line."
  }

  $expectedHash = $Matches[1].ToLowerInvariant()
  $relativePath = $Matches[2].Trim()
  if ([IO.Path]::IsPathRooted($relativePath) -or $relativePath -match '(^|[\\/])\.\.([\\/]|$)') {
    Stop-WithError "Unsafe path in SHA256SUMS."
  }

  $fullPath = [IO.Path]::GetFullPath((Join-Path (Get-Location) $relativePath))
  if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
    Stop-WithError "Manifest file is missing: $relativePath"
  }

  $actualHash = (Get-FileHash -LiteralPath $fullPath -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actualHash -ne $expectedHash) {
    Stop-WithError "SHA-256 mismatch: $relativePath"
  }
  $verifiedPaths[$relativePath.Replace('\', '/')] = $true
}

$requiredManifestPaths = @(
  "dist/worker.js",
  "dist/$($wasmFiles[0].Name)",
  "package.json",
  "package-lock.json",
  "wrangler.toml",
  "wrangler.handoff.toml",
  "DEPLOY.ps1",
  "README.md"
)
foreach ($relativePath in $requiredManifestPaths) {
  if (-not $verifiedPaths.ContainsKey($relativePath)) {
    Stop-WithError "Required file is not covered by SHA256SUMS: $relativePath"
  }
}

$handoffConfig = Get-Content -LiteralPath ".\wrangler.handoff.toml" -Raw
if ($handoffConfig -notmatch '(?m)^main\s*=\s*"dist/worker\.js"\s*$' -or
    $handoffConfig -notmatch '(?m)^no_bundle\s*=\s*true\s*$' -or
    $handoffConfig -notmatch '(?m)^find_additional_modules\s*=\s*true\s*$' -or
    $handoffConfig -notmatch '(?m)^workers_dev\s*=\s*true\s*$') {
  Stop-WithError "The handoff Wrangler config is not the expected isolated prebuilt configuration."
}
if ($handoffConfig -match '(?im)^\s*(routes|route|workers_dev\s*=\s*false|d1_databases|kv_namespaces|r2_buckets|services)\s*=') {
  Stop-WithError "The handoff config contains an unexpected route or binding."
}

Write-Host "All handoff SHA-256 checks passed."
Write-Host "Verified precompiled module: $($wasmFiles[0].Name)"
Write-Host "Installing the exact Wrangler version pinned by package-lock.json..."
npm ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) {
  Stop-WithError "npm ci failed. No deployment was attempted."
}

$versionOutput = & npm exec --offline -- wrangler --version
if ($LASTEXITCODE -ne 0 -or ($versionOutput -join " ") -notmatch '(?<!\d)4\.0\.0(?!\d)') {
  Stop-WithError "The local handoff does not contain the expected pinned Wrangler 4.0.0."
}

Write-Host "Deploying only the isolated workers.dev benchmark Worker."
Write-Host "This command does not create AUTH_BENCH_TOKEN or modify Pages/D1."
Write-Host "Do not continue unless the owner has separately authorized this deployment."
& npm exec --offline -- wrangler deploy --config .\wrangler.handoff.toml
if ($LASTEXITCODE -ne 0) {
  Stop-WithError "Wrangler deployment failed."
}
