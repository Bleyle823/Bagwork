# Idempotent Bagwork folder scaffold (directories, .gitkeep, workspace package shells).
$ErrorActionPreference = "Stop"
$Root = if ($PSScriptRoot) { Split-Path $PSScriptRoot -Parent } else { Get-Location }

$dirs = @(
  "apps/web/packages/engine/src",
  "apps/web/packages/sdk/src",
  "apps/web/packages/venues/src",
  "apps/web/public",
  "apps/web/scripts",
  "apps/web/migrations",
  "apps/web/src/app/(site)",
  "apps/web/src/app/(trade)",
  "apps/web/src/app/api",
  "apps/web/src/components/landing",
  "apps/web/src/components/trade",
  "apps/web/src/lib",
  "apps/indexer/src",
  "apps/rfq/src",
  "programs/bagwork-vault/src",
  "programs/bagwork-markets/src",
  "programs/bagwork-combo/src",
  "migrations",
  "docs/diagrams",
  "infra/goldsky"
)

$packageJson = @{
  "apps/web/package.json"                       = @{ name = "bagwork-web"; version = "0.1.0"; private = $true }
  "apps/indexer/package.json"                   = @{ name = "bagwork-indexer"; version = "0.1.0"; private = $true }
  "apps/rfq/package.json"                       = @{ name = "bagwork-rfq"; version = "0.1.0"; private = $true }
  "apps/web/packages/engine/package.json"       = @{ name = "@bagwork/engine"; version = "0.1.0"; private = $true }
  "apps/web/packages/sdk/package.json"          = @{ name = "@bagwork/sdk"; version = "0.1.0"; private = $true }
  "apps/web/packages/venues/package.json"       = @{ name = "@bagwork/venues"; version = "0.1.0"; private = $true }
}

foreach ($rel in $dirs) {
  $path = Join-Path $Root $rel
  if (-not (Test-Path $path)) {
    New-Item -ItemType Directory -Path $path -Force | Out-Null
  }
  $gitkeep = Join-Path $path ".gitkeep"
  if (-not (Test-Path $gitkeep)) {
    [System.IO.File]::WriteAllText($gitkeep, "")
  }
}

foreach ($rel in $packageJson.Keys) {
  $path = Join-Path $Root $rel
  $parent = Split-Path $path -Parent
  if (-not (Test-Path $parent)) {
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
  }
  if (-not (Test-Path $path)) {
    $json = $packageJson[$rel] | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText($path, $json)
  }
}

Write-Output "Scaffold updated under $Root"