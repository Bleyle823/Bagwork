# Deploy Bagwork programs to Solana devnet.
# Requires solana, anchor, and a funded ~/.config/solana/id.json.
$ErrorActionPreference = "Stop"
solana config set --url devnet
solana airdrop 2
anchor build
anchor deploy --provider.cluster devnet
Write-Host "Write the printed program ids into .env.local as NEXT_PUBLIC_*_PROGRAM and the test mint as NEXT_PUBLIC_USDC_MINT."
