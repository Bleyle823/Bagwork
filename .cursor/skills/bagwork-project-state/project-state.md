# Bagwork — full project state

Last verified **2 Dec 2026**. This is the handoff for a later agent. Prefer this file over `PLAN.md` when they disagree.

## What Bagwork is

A **Bagwork-branded** clone of the public Totalis trade UI and Solana parlay workflow. Purple, Bagwork wordmark. Not a Totalis fork: no Totalis name in the product, no calls to their on-chain program.

Product split (intentional, not a bug):

- **Singles** — Totalis (on Hyperliquid) uses HIP-4. Bagwork does **not** use Hyperliquid. Display = **Polymarket** (Gamma catalog + CLOB). Kalshi is an optional second catalog. Cash and matching still live on the **Supabase Postgres book**, not on `bagwork_markets` yet.
- **Parlays** — Totalis Solana RFQ + vault. Bagwork implements the same status machine in HTTP + `bagwork_vault`: quote request → maker quotes (15s) → commit (5s) → `lock_parlay` → settle win / lose / void.

Sources used: public Totalis docs (`https://docs.totalis.trade`), `https://app.totalis.trade/` (UI only), local Totalis docs under `C:\Users\Omen\Desktop\docs-main\solana\` if present. `C:\Users\Omen\Desktop\rea-main` is the REA toolkit, not a Totalis dump. Their published program `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme` must never receive Bagwork transactions. REA cannot open that program as an ELF from public RPC account data.

## Hard constraints (do not “helpfully” violate)

1. No Totalis branding in UI copy, logos, or env-facing names.
2. No txs to `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme`.
3. Do not invent 24h movers or OI. Board stats come from venue catalog fields.
4. Never print, commit, or echo `SOLANA_PAYER_KEY`, mnemonic seed phrases, or buffer-recovery phrases. `.env*` is gitignored except `.env.example`.
5. Do not regenerate program keypairs / `declare_id!` unless the user asks for new ids. The deployed ELF must match the id.
6. Next.js in this repo is **16.4.6**. Read `apps/web/node_modules/next/dist/docs/` before using old App Router APIs. Dev server port is **3847**.
7. Root `.env` is **not** loaded by `next dev`. Chain signing needs `SOLANA_PAYER_KEY` and `NEXT_PUBLIC_USDC_MINT` in **`apps/web/.env`**.

## Repo layout

| Path | Role |
| --- | --- |
| `apps/web` | Next.js 16 trade + landing UI |
| `apps/web/src/lib/db.ts` | Neon book: orders, RFQ, combos, `chain_ops` |
| `apps/web/src/lib/chain.ts` | Devnet vault client (`open_vault`, `faucet`, `lock_parlay`, `settle`) |
| `apps/web/packages/engine` | Matcher, combo quotes, fees (`takerFee` is **floor**) |
| `apps/web/packages/venues` | Polymarket Gamma + Kalshi adapters and logos |
| `apps/web/packages/sdk` | Typed ids / client helpers |
| `apps/indexer` | Venue catalog + CLOB WS + Kalshi books + devnet RPC `chain_events` + settle crank (does not talk to Totalis) |
| `apps/rfq` | Quote service workspace |
| `programs/bagwork-vault` | Gross / locked / free, faucet, lock, settle |
| `programs/bagwork-markets` | On-chain single book (deployed, not wired as live matcher) |
| `programs/bagwork-combo` | Worst-case combo lock vs `bagwork_markets` |
| `migrations/` and `apps/web/migrations/` | `001` init + `002_rfq.sql` + `003_indexer.sql` (`book_snapshots`, `venue_trades`, `chain_events`, `pnl_daily`, `trader_stats`, `goldsky` schema) |
| `infra/goldsky/` | Turbo YAML `bagwork-solana-supabase.yaml` + operator README. Mirror `pipeline.yaml` is a pointer only. |
| `docs/indexer.plan.md` | Exhaustive Totalis-vs-Bagwork index contract (charts, books, PnL, Goldsky tandem) |
| `docs/totalis-parity.plan.md` | HL blog vs Bagwork gap table + phased work order (display → wallet → Combo → markets) |
| `scripts/build-and-deploy-devnet.ps1` | **Working** Windows SBF build + QUIC deploy + bootstrap |
| `scripts/deploy-devnet.ps1` | Older shorter script; prefer `build-and-deploy-devnet.ps1` |
| `docs/parlay-workflow.md` | Status machine and fees |
| `docs/deploy-devnet.plan.md` | Deploy order (mint authority = faucet PDA) |
| `docs/backend-clone.plan.md` | Backend clone notes |
| `docs/restore-frontend.plan.md` | Frontend restore after Neon cutover (done) |

## Work already completed

### UI (Totalis-shaped, Bagwork-branded)

Restored after a Neon cutover that looked like a “lost frontend” but was an empty catalog. Surfaces:

- `/markets` board, featured carousel (unique titles; UCL titles skipped unless subcategory is Champions League), weekly card
- `/markets/[slug]` ticket + book; live **1H / 6H / 1D / 1W / ALL** chart + 2s poll (`MarketLive` → `/api/v1/markets/{slug}/live`)
- `/combo` slip with competing quotes (Keel, Northline, Sable)
- `/portfolio` cash, positions, PnL
- `/social`, following, leaderboard, `/traders/[name]`
- Landing at `/` purple Bagwork
- Sign-in: httpOnly cookie `bagwork_session`. Visitor cookie `bagwork_rid` (HMAC). Display names must not use hyphens (POST `/api/session` 400).
- Deposit dialog: paper + on-chain faucet when chain is ready. Privy is optional (`NEXT_PUBLIC_PRIVY_APP_ID`); without it the dialog says Privy is not configured.

Catalog quirks already fixed: Gamma UCL title leak; featured carousel duplicate titles; visitor quote 429; taker fee ceil→floor; combo UI double-counting fee; vault GET remaining as gross.

### Backend / Neon

- Pooled `DATABASE_URL` (Neon). Empty URL falls back to PGlite in `apps/web/.data`.
- House account `HOUSE_ID` `00000000-0000-4000-8000-0000000000a1`.
- Venue sync is fire-and-forget if questions already exist so `/markets` is not blocked.
- RFQ tables in `002_rfq.sql`. Commit/accept insert `chain_ops` (`lock_parlay` / `settle`, `status` `confirmed` or `paper`).
- Indexer tables in `003_indexer.sql` (applied on web bootstrap and by `apps/indexer`). `rankTraders` prefers view `trader_stats`.
- Paper e2e already passed earlier (user `e2etester`, UCL Barcelona, Keel quotes) **before** chain.ready. That session still appears in the browser (~$1,070 cash, Barcelona position).

### Solana programs (source)

Anchor 0.31.1. Vault instructions: `open_vault`, `faucet` (cap `1_000_000_000` micro per ix, `faucet_taken` cap `10 * FAUCET_CAP`), `deposit`, `withdraw`, `lock_parlay(stake, collateral)`, `settle(outcome 0|1|2, stake, payout)` with payout > stake on win.

PDA seeds: vault `["vault", owner]`, token account `["tokens", owner]`, mint authority `["faucet"]`.

House and fee keypairs: SHA-256(payer secret || `"bagwork-house"` | `"bagwork-fee"`) first 32 bytes as ed25519 seed. Do not re-derive in docs by dumping the secret.

### Windows SBF build (do not re-download tools)

This machine is Windows. Agave installer needed admin; CLI is the user tarball:

- Solana / Agave CLI **2.2.20** at `%USERPROFILE%\.local\share\solana\v2.2.20\solana-release\bin`
- platform-tools **v1.48** at `%USERPROFILE%\.cache\solana\v1.48\platform-tools` (junction from the SDK `dependencies/platform-tools` path; **junctions work, symlinks fail os error 1314**)
- Host **cargo 1.100** must run metadata (lockfile + edition2024 crates). Solana **rustc 1.84.1-dev** compiles SBF (`sbpf-solana-solana`).
- `cpufeatures 0.3` / `blake3 1.8` need rustc 1.85+. **Cargo.lock pins `blake3` 1.5.5**. `.cargo/config.toml` sets `resolver.incompatible-rust-versions = "fallback"`.
- No Visual Studio `link.exe`. Host proc-macros link with **lld-link** from platform-tools llvm + **xwin** splat at `%USERPROFILE%\.xwin` (headers/libs exist; xwin symlink step also hits 1314 and can be ignored if `kernel32.lib` is present).
- `cargo-build-sbf` on Windows checks for extensionless files named `rustc` and `cargo` in platform-tools `rust/bin` (not `.exe`). The build script copies those.
- Put host `cargo.exe` into platform-tools `rust/bin` so metadata uses 1.100 while `rustc` stays 1.84.
- Flags: `--skip-tools-install --no-rustup-override`. Do **not** put `tools\rust\bin` ahead of host cargo without replacing `cargo.exe`.

Working recipe: `scripts/build-and-deploy-devnet.ps1`.

### Devnet deploy (done 2 Dec 2026)

| Item | Value |
| --- | --- |
| Cluster | `https://api.devnet.solana.com` |
| Payer | `8S7wsCxp2HPupeKRYLbgobK1gToVV8MDqFQ9LeJ9eY7t` |
| Vault | `GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv` |
| Markets | `GHdTxQepFjVLxztDxJtaVAmaygtmafZ9KzrJ5RfDk6A7` |
| Combo | `6w31dMzEYoqeMFSbFdBrfHbNArwUZPCYQjKLaPAfdhJa` |
| Test USDC (6 decimals, faucet PDA mint authority) | `7bEkF8uXGTsS6HHHymVqefvMNMcSuvcf4T6hgXUWQiFN` |

Deploy signatures:

- Vault [5ghVGHkYXBQUZAa4aYzhjHaADLEBxUS8dr2FseHdCMu7dKGoz4DLoch4p6Um2p2CRz7ytxERzvyY4Pd4sGzJAToV](https://explorer.solana.com/tx/5ghVGHkYXBQUZAa4aYzhjHaADLEBxUS8dr2FseHdCMu7dKGoz4DLoch4p6Um2p2CRz7ytxERzvyY4Pd4sGzJAToV?cluster=devnet)
- Markets [4FtUfTEaRdEnRvKAE7kc22PQBFTEkjdenNNo7j7eb3pi68XTtWk3PBk84uxSf2sX9eDLL7ZSuZhLyDF4Mnv4dog](https://explorer.solana.com/tx/4FtUfTEaRdEnRvKAE7kc22PQBFTEkjdenNNo7j7eb3pi68XTtWk3PBk84uxSf2sX9eDLL7ZSuZhLyDF4Mnv4dog?cluster=devnet)
- Combo [5WMCW4WqZbBkcqicqHBf5rnPjyH86tzbSafyZCdi9PJ8CRfe7wN3sNZ7QFXBibAB86mgb8kdacf6qg3fDoYjHiQL](https://explorer.solana.com/tx/5WMCW4WqZbBkcqicqHBf5rnPjyH86tzbSafyZCdi9PJ8CRfe7wN3sNZ7QFXBibAB86mgb8kdacf6qg3fDoYjHiQL?cluster=devnet)

`solana program deploy --use-rpc` against public RPC **429 / max retries**. Successful path: `--use-quic --max-sign-attempts 12 --with-compute-unit-price 100000`. After deploy, remaining payer balance was about **5.89 SOL**.

Bootstrap: `apps/web/scripts/bootstrap-devnet.mts` (from `apps/web` so node_modules resolve). Creates the mint if missing, writes `NEXT_PUBLIC_USDC_MINT` to root `.env` and `apps/web/.env`, opens payer/house/fee vaults, faucets $1000 user + house.

`chain.ts` must not import `@bagwork/engine` if the bootstrap script loads it with Node (workspace package resolution). Re-exports were removed; `db.ts` imports engine directly.

### On-chain e2e (done)

Against `http://localhost:3847` with visitor cookie then session:

- `GET /api/vault` → `mode: "devnet"`, program vault id above
- `POST /api/deposit` mints via `faucetOnChain` (always the **payer** vault, then credits the session’s Neon cash)
- `POST /api/orders` single on the Neon book — 200
- `POST /api/combos/quote` then `POST /api/combos/accept` → `chain: "confirmed"`
- `chain_ops`: `instruction=lock_parlay`, `status=confirmed`, signature [54jVMReeaamMFAXRBnBzTLajB62AECmUvhUC5M1eipwS9PdgyrMWz3kVfDvVFJYTN3py9fi1yYtKRhzsyFjvEmbC](https://explorer.solana.com/tx/54jVMReeaamMFAXRBnBzTLajB62AECmUvhUC5M1eipwS9PdgyrMWz3kVfDvVFJYTN3py9fi1yYtKRhzsyFjvEmbC?cluster=devnet)

Quotes expire in **15 seconds**; commit/accept immediately. GET `/markets` does not issue `bagwork_rid`; `GET /api/session` does (`ensureVisitor`). Missing visitor cookie → POST session **429** (“Too many requests”).

### Indexer + Goldsky (done 2 Dec 2026)

Contract: `docs/indexer.plan.md`. Hot path rule: `/markets`, charts, books, portfolio, leaderboard read **only Neon public**. Goldsky never sits on a click.

**Two planes**

| Plane | Tool | Neon sink |
| --- | --- | --- |
| Venue (odds, charts, books, tape) | `apps/indexer` + `@bagwork/venues` | `public.candles`, `book_snapshots`, `venue_trades`, `outcomes.price_tenths` |
| Devnet chain | indexer `getSignaturesForAddress` on the three program ids | `public.chain_events`; confirms `chain_ops.signature` |
| Mainnet chain (later) | Goldsky Turbo `solana.instructions` 1.0.0 | `goldsky.solana_instructions` |

Goldsky CLI is logged in (Default Project `project_cmrd6ui3y9j4n01xlh4pf2snd`). Turbo binary **0.13.2** at `%USERPROFILE%\.goldsky\bin\turbo.exe`. Dataset `solana.instructions` is **Turbo-only**. There is **no `solana-devnet` dataset** — do not try Mirror YAML or `solana-devnet` chain prefixes.

**Live Goldsky**

- Secret `BAGWORK_POSTGRES` (JDBC postgres, **direct** Supabase direct host, strip `-pooler`). Create with `node scripts/goldsky-postgres-secret.mjs` (spawns the Node Goldsky bin so JSON quotes survive Windows `cmd`). Never print `DATABASE_URL` or the secret JSON.
- Pipeline **`bagwork-solana-supabase`**: `resource_size: s`, no `start_block` (latest slot), filter the three **deployed** program ids, sink schema `goldsky` table `solana_instructions`. Status when last checked: **Running**. Idle until those ids exist on mainnet.
- Turbo SQL column for the tx id is `signature` (not `tx_signature`) even though `goldsky dataset get` lists `tx_signature`.
- Do not `start_block` genesis. Do not sink into `public`. Do not use a 512 MB free DB for a full Solana backfill.
- Goldsky Feeds `/polymarket/activity|positions|balances` is one Polygon wallet, not CLOB history. Do not use it for charts.

**Venue ingest**

- Polymarket: Gamma catalog; CLOB `prices-history` (`interval` + `fidelity` minutes, floor 1; `interval=max` + `fidelity=1` returns `[]`); REST `/book`; WS `wss://ws-subscriptions-clob.polymarket.com/ws/market` (`PING` every 10s).
- Kalshi: `series/{series}/markets/{ticker}/candlesticks` (`period_interval` 1 / 60 / 1440); orderbook yes/no bids (NO bid at *p* = YES ask at *1-p*).
- Catalog tick: `loadVenues({ books: false, history: true })` then persist. Hot books every 2s for featured + `indexer_cursors` `watch:{slug}` (bumped by the live API). History backfill is week+day merged, not last-48 1d points.
- One `INDEX_ONCE=1` catalog stored **84** questions (~287s persist on Supabase pooler). Run `npm run index` to keep WS + books + chain pollers up.

**UI**

- `ChanceChart` is time-based when points include `ts`. Featured board uses `LiveChanceChart`. Market page uses `MarketLive` range chips + `OrderBook` from `book_snapshots` (fallback `questions.meta.venues`).
- `getCandles(ids, range)` windows `1h|6h|1d|1w|all` (all capped 1500 pts/outcome).

**Do not redo:** Goldsky login, turbo install, `BAGWORK_POSTGRES` secret, Turbo apply of `bagwork-solana-supabase`, `003` schema, live poll route.

## Money rules (engine)

- Taker fee `floor(bet_micro * 100 / 10000)` (1%). User cost = bet − fee. Odds on **net**.
- Profit fee 1% of winner profit, frozen on the position.
- Bet $1–$1000 (`1e6`–`1e9` micro). Legs 1–5, unique questions. Exclusion keys must not overlap.
- Makers: Keel vig 0.968, Northline 0.94, Sable 0.9. Max multiplier 50.
- `lock_parlay(stake=userCost, collateral=mmRisk)` where `mmRisk = payout − userCost`.

## Runtime how-to

```bash
npm install
# copy .env.example → .env AND apps/web/.env
# fill DATABASE_URL (Supabase pooled), SOLANA_PAYER_KEY, NEXT_PUBLIC_USDC_MINT (already set on this machine)
npm run dev
```

App: `http://localhost:3847`. First `/markets` can take ~25s while venues load.

Chain is paper until both payer and mint are in **`apps/web/.env`**. Restart `next dev` after changing those vars.

Rebuild/redeploy (Windows, only if the user asks):

```powershell
# needs platform-tools v1.48, xwin splat, funded ~/.config/solana/id.json
.\scripts\build-and-deploy-devnet.ps1
```

Do not use `--use-rpc` on `api.devnet.solana.com`.

## Still open (legitimate next work)

Follow **`docs/totalis-parity.plan.md`**. Phase 0–3 are in the app. Do not start Phase 4 until a live Combo lock/settle is confirmed on explorer.

- **Phase 4:** `bagwork_markets` live matching — deployed only; singles are view + 1-leg RFQ. No house CLOB.
- Cash-out is a formula bid (paper) or void-unlock (chain). Not a 30s maker-only RFQ yet.
- Goldsky Turbo `bagwork-solana-supabase` **Running** but matches nothing until programs are on **mainnet**.
- Full Totalis-style SSE/WS for RFQ (`rfq:{id}`) is not built; live market books/tape use Supabase Realtime when env is set. Phase 5.
- Host IDL and `_gs_decode_instruction_data` on the Turbo transform (v1 stores raw `data` / `accounts`).
- `scripts/deploy-devnet.ps1` is stale vs `build-and-deploy-devnet.ps1`.
- `PLAN.md` still says paper-only sign-in and localnet-first; treat as historical. Prefer this file, `docs/totalis-parity.plan.md`, and `docs/indexer.plan.md`.

## Do not redo

- Do not clone Totalis UI from scratch or re-port Figma; the trade shell is in `apps/web/src/components/trade/`.
- Do not reinstall Solana CLI or re-download the 537MB platform-tools archive if `rustc.exe` already exists under `.cache\solana\v1.48`.
- Do not `solana-keygen new` for program ids.
- Do not airdrop on public RPC (410) as the primary funding path; the payer was funded with test SOL by the user.
- Do not switch `@solana/web3.js` to v2/v3; the app is pinned **1.98.4** plus `@solana/spl-token` `^0.4.15` and `bs58`.
- Do not put platform-tools `cargo` 1.84 first on PATH without replacing it with host cargo 1.100.
- Do not point Goldsky at the Supabase **pooler** host (use direct `db.*`). Do not `start_at: earliest` / genesis `start_block` on Solana Turbo.
- Do not recreate `BAGWORK_POSTGRES` or re-apply `bagwork-solana-supabase` unless the secret is missing (`goldsky secret list`) or the pipeline is not Running (`goldsky turbo list`).

## Key env (names only)

`DATABASE_URL`, `NEXT_PUBLIC_SOLANA_CLUSTER=devnet`, `NEXT_PUBLIC_VAULT_PROGRAM`, `NEXT_PUBLIC_MARKETS_PROGRAM`, `NEXT_PUBLIC_COMBO_PROGRAM`, `NEXT_PUBLIC_USDC_MINT`, `SOLANA_RPC_URL`, `SOLANA_PAYER_KEY`, `NEXT_PUBLIC_PRIVY_APP_ID` (optional), `INDEX_INTERVAL_MS`, `INDEX_BOOK_MS`, `INDEX_CHAIN_MS`, `GOLDSKY_POSTGRES_SECRET=BAGWORK_POSTGRES`. Values for programs and mint belong in `.env.example` and the README; the payer secret and database password do not.

