# Programs

`bagwork_markets` is the single-outcome book. A crossing order is meant to update both traders. `bagwork_combo` locks the worst case across open parlays. `bagwork_vault` is the gross, locked, and free balance, and it settles a parlay in one instruction.

![Vault](../docs/diagrams/vault.svg)

Devnet ids are in the root `Anchor.toml` and must match `target/deploy/*-keypair.json`. They are already on cluster `https://api.devnet.solana.com` (2 Dec 2026):

| Program | Id |
| --- | --- |
| `bagwork_vault` | `GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv` |
| `bagwork_markets` | `GHdTxQepFjVLxztDxJtaVAmaygtmafZ9KzrJ5RfDk6A7` |
| `bagwork_combo` | `6w31dMzEYoqeMFSbFdBrfHbNArwUZPCYQjKLaPAfdhJa` |

Test USDC: `7bEkF8uXGTsS6HHHymVqefvMNMcSuvcf4T6hgXUWQiFN` (faucet PDA is mint authority). Redeploy with `scripts/build-and-deploy-devnet.ps1` and `--use-quic`, not public-RPC `--use-rpc`. Wallet: `~/.config/solana/id.json` (copy of the payer; do not echo the secret).
