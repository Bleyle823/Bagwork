# Programs

`bagwork_markets` is the single-outcome book. A crossing order is meant to update both traders. `bagwork_combo` locks the worst case across open parlays. `bagwork_vault` is the gross, locked, and free balance, and it settles a parlay in one instruction.

![Vault](../docs/diagrams/vault.svg)

Devnet ids are in the root `Anchor.toml`. Deploy with `scripts/deploy-devnet.ps1` once Solana and Anchor are on the machine and the wallet at `~/.config/solana/id.json` has devnet SOL. The vault program id in the source has to match the keypair you deploy. The placeholder id is `7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU`.
