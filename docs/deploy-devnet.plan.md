# Deploy Bagwork programs to Solana devnet and run on-chain e2e

Cluster is **devnet**. Do not send transactions to third-party program `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme`. The payer secret stays in `.env` only; never print it, never commit it.

## Why this order

`bagwork_vault` faucet can only mint if the test USDC mint authority is the vault PDA `["faucet"]`. So: generate program ids → build → deploy vault (and markets/combo) → create the mint → hand mint authority to that PDA → wire env → open user/house/fee vaults → faucet → lock_parlay → settle.

Paper Neon cash stays the book. When `SOLANA_PAYER_KEY` and `NEXT_PUBLIC_USDC_MINT` are both set, commit and settle also submit vault instructions and store the signature on `chain_ops`.

## Steps

1. Confirm Solana + Rust (or Agave `cargo-build-sbf`). Load the payer into `~/.config/solana/id.json` without echoing the key. Check devnet SOL; airdrop only if the balance cannot cover three program deploys.
2. Generate program keypairs under `target/deploy/`. Write the pubkeys into `declare_id!`, `Anchor.toml`, combo’s `MARKETS_PROGRAM`, and env examples. Rebuild so the ELF matches the id.
3. `solana program deploy` vault, markets, combo on `https://api.devnet.solana.com`.
4. Create a 6-decimal test USDC mint. Set mint authority to vault PDA `["faucet"]`. Write `NEXT_PUBLIC_USDC_MINT` into root `.env` and `apps/web/.env`. Copy `SOLANA_PAYER_KEY` into `apps/web/.env` so Next can sign (root `.env` is not loaded by `next dev`).
5. Chain client: `open_vault`, `faucet`, `lock_parlay`, `settle`. House and fee vaults use stable keypairs derived from the payer. Deposit API calls faucet when chain is ready. Commit/settle write real signatures.
6. End-to-end against the running app: sign in → faucet → one single → two-leg combo (expect `chain_ops.status = confirmed` and a devnet signature) → settle crank or explicit settle → portfolio + `/api/vault` `mode: "devnet"`.

## Out of scope

Privy embedded wallets. Singles still clear on the Neon book; `bagwork_markets` is deployed and initialized only if a cheap smoke ix is needed. No third-party program calls.
