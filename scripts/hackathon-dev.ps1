# Start indexer, Keel maker, and the web app for a hackathon demo.
# Requires secrets in apps/web/.env (not the repo-root .env).

$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

Write-Host "indexer + keel + web on :3847"
Write-Host "Set SOLANA_RPC_URL / NEXT_PUBLIC_SOLANA_RPC to Helius before a live demo."

Start-Process npm -ArgumentList "run","index" -WorkingDirectory (Get-Location)
Start-Sleep -Seconds 2
Start-Process npm -ArgumentList "run","rfq" -WorkingDirectory (Get-Location)
Start-Sleep -Seconds 2
npm run dev
