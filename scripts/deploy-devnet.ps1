# Deploy Bagwork programs to Solana devnet and mint test USDC.
# Requires solana + cargo-build-sbf on PATH and a funded ~/.config/solana/id.json.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
solana config set --url https://api.devnet.solana.com
solana config set --keypair "$env:USERPROFILE\.config\solana\id.json"
cargo-build-sbf --manifest-path programs/bagwork-vault/Cargo.toml
cargo-build-sbf --manifest-path programs/bagwork-markets/Cargo.toml
cargo-build-sbf --manifest-path programs/bagwork-combo/Cargo.toml
solana program deploy target/deploy/bagwork_vault.so --program-id target/deploy/bagwork_vault-keypair.json
solana program deploy target/deploy/bagwork_markets.so --program-id target/deploy/bagwork_markets-keypair.json
solana program deploy target/deploy/bagwork_combo.so --program-id target/deploy/bagwork_combo-keypair.json
npx --workspace=bagwork-web tsx scripts/bootstrap-devnet.mts
Write-Host "Programs deployed. NEXT_PUBLIC_USDC_MINT is now in .env and apps/web/.env."
