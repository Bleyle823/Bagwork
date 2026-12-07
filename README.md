# Bagwork

Prediction markets and parlays on Solana. Singles use Polymarket the way Totalis uses Hyperliquid: the yes/no ticket, the book, and the price history come from Polymarket. Parlays follow the Totalis Solana workflow in [docs/parlay-workflow.md](docs/parlay-workflow.md). Kalshi is a second public catalog. Settlement is the Bagwork programs on Solana devnet, in test USDC.

![Product split](docs/diagrams/product-split.svg)

## Run it

```bash
npm install
cp .env.example .env
cp .env.example apps/web/.env
npm run dev
```

The app listens on port **3847**. `next dev` loads **`apps/web/.env`**, not the repo-root `.env`. Leave `DATABASE_URL` empty and the book is stored in `apps/web/.data`. For a shared hosted book, set `DATABASE_URL` to the Supabase **transaction pooler** and `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` for live market Realtime. Setup: [docs/supabase-mcp-setup.md](docs/supabase-mcp-setup.md). The first request creates the schema and loads open markets from Polymarket and Kalshi.

```bash
npm test
npm run index
npm run rfq
```

Hackathon demo (devnet E2E): keep all three running. Plan: [docs/hackathon-complete.plan.md](docs/hackathon-complete.plan.md). `npm run rfq` is the **Keel maker bot** (own vault, quotes or declines). Point `SOLANA_RPC_URL` and `NEXT_PUBLIC_SOLANA_RPC` at Helius/OrbitFlare — public `api.devnet.solana.com` 429s a live lock.

Judge loop: Sign in (Privy/Phantom) → Deposit faucet → 2-leg Combo → sign `lock_parlay` → explorer → cash out. Header shows Keel online/offline. `GET /api/v1/health` is the same check. `npm run smoke` locks $4 vs Keel and voids it on the payer wallet (prints explorer URLs).

Set `NEXT_PUBLIC_PRIVY_APP_ID` for the embedded Solana wallet. Phantom can sign in without Privy. Deposit mints test USDC into the **user vault PDA**. Combos lock only after the wallet signs `lock_parlay`.

## Devnet deployment

Cluster: `https://api.devnet.solana.com`. Programs are **already deployed** (2 Dec 2026). Do not regenerate ids.

| Program | Id | Deploy tx |
| --- | --- | --- |
| `bagwork_vault` | `GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv` | [explorer](https://explorer.solana.com/tx/5ghVGHkYXBQUZAa4aYzhjHaADLEBxUS8dr2FseHdCMu7dKGoz4DLoch4p6Um2p2CRz7ytxERzvyY4Pd4sGzJAToV?cluster=devnet) |
| `bagwork_markets` | `GHdTxQepFjVLxztDxJtaVAmaygtmafZ9KzrJ5RfDk6A7` | [explorer](https://explorer.solana.com/tx/4FtUfTEaRdEnRvKAE7kc22PQBFTEkjdenNNo7j7eb3pi68XTtWk3PBk84uxSf2sX9eDLL7ZSuZhLyDF4Mnv4dog?cluster=devnet) |
| `bagwork_combo` | `6w31dMzEYoqeMFSbFdBrfHbNArwUZPCYQjKLaPAfdhJa` | [explorer](https://explorer.solana.com/tx/5WMCW4WqZbBkcqicqHBf5rnPjyH86tzbSafyZCdi9PJ8CRfe7wN3sNZ7QFXBibAB86mgb8kdacf6qg3fDoYjHiQL?cluster=devnet) |

Test USDC mint (6 decimals, mint authority = vault PDA `["faucet"]`): `7bEkF8uXGTsS6HHHymVqefvMNMcSuvcf4T6hgXUWQiFN`.

Payer (pubkey only): `8S7wsCxp2HPupeKRYLbgobK1gToVV8MDqFQ9LeJ9eY7t`. Keep `SOLANA_PAYER_KEY` in `.env` / `apps/web/.env` only; never commit it.

When both payer and mint are set, `/api/vault` returns `mode: "devnet"`. Singles still match on Supabase Postgres. Parlay commit/accept calls `lock_parlay` and stores the signature on `chain_ops`. Example lock: [54jVMRe…](https://explorer.solana.com/tx/54jVMReeaamMFAXRBnBzTLajB62AECmUvhUC5M1eipwS9PdgyrMWz3kVfDvVFJYTN3py9fi1yYtKRhzsyFjvEmbC?cluster=devnet).

Rebuild or upgrade programs on Windows with `scripts/build-and-deploy-devnet.ps1` (platform-tools v1.48, host cargo 1.100, Solana rustc 1.84, xwin + lld-link). Deploy with `--use-quic`; public RPC `--use-rpc` rate-limits. Then `node --experimental-strip-types --experimental-transform-types scripts/bootstrap-devnet.mts` from `apps/web`.

Do not send transactions to Totalis program `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme`. Agent handoff: `.cursor/skills/bagwork-project-state/`. Indexer contract: [docs/indexer.plan.md](docs/indexer.plan.md).

## Indexer and Goldsky

Venue charts, order books, and tape (Polymarket CLOB + Kalshi) and **devnet** program logs are ingested by `apps/indexer` into Supabase `public`. Goldsky has no Solana devnet dataset.

Goldsky Turbo pipeline **`bagwork-solana-supabase`** filters mainnet `solana.instructions` to the three program ids above and upserts into schema `goldsky` via secret `BAGWORK_POSTGRES` (direct `db.<ref>.supabase.co`). It stays idle until those programs exist on mainnet. Recreate the secret with `node scripts/goldsky-postgres-secret.mjs`. YAML: [infra/goldsky/bagwork-solana-supabase.yaml](infra/goldsky/bagwork-solana-supabase.yaml).

Keep venue data fresh with `npm run index`. Market pages use **Supabase Realtime** for books/tape when public Supabase env is set; charts still load from `/api/v1/markets/{slug}/live` by range.

## Where to click

- `/markets` the board, including the weekly leaderboard card
- `/portfolio` cash, positions, profit and loss, deposit
- `/social` the feed, a profile popover, and the leaderboard
- `/combo` the slip
- a market page for the ticket and the book

## Layout

Each directory can be copied into its own repository later.

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js trading app |
| `apps/indexer` | Polymarket/Kalshi + CLOB WS + devnet RPC → Supabase |
| `apps/rfq` | Keel maker bot (polls open RFQs, posts quotes from its vault) |
| `apps/web/packages/engine` | Matcher, collateral, fees |
| `apps/web/packages/venues` | Venue adapters |
| `apps/web/packages/sdk` | Typed client |
| `programs` | Anchor programs, including `bagwork-vault` |
| `infra/goldsky` | Turbo pipeline `bagwork-solana-supabase` (mainnet → Supabase `goldsky`) |
| `docs` | Parlay workflow and diagrams |

Program ids, the test mint, and the RPC URL are in `.env.example`. The longer product write-up belongs on the Bagwork Mintlify site. These pages are the git copy. Current agent-facing state lives in `.cursor/skills/bagwork-project-state/`.
