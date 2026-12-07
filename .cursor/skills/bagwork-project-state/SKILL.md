---
name: bagwork-project-state
description: Current Bagwork product state, live Solana devnet program ids, Goldsky+Supabase indexer, what is already built, and what not to redo. Use when picking up Bagwork, continuing work, deploying, cloning Totalis, touching the vault/parlay path, Supabase, Goldsky, charts/orderbook, or Windows cargo-build-sbf.
---

# Bagwork project state

Read [project-state.md](project-state.md) before changing architecture, regenerating program ids, or deploying.

## Hard rules

- Branding is **Bagwork** (purple). Do not use the Totalis name or marks in the product.
- Do **not** send transactions to Totalis program `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme`.
- Do **not** invent 24h movers / open interest. Catalog, books, charts, and Combo settlement come from **Polymarket** (Gamma + CLOB). Kalshi is optional extra only.
- Do **not** use Hyperliquid: no HIP-4, HyperCore, HyperEVM, HL RPC, builder codes, or HYPE. Totalis-on-HL is UX reference only. See `docs/totalis-parity.plan.md` venue law.
- Never print, log, or commit `SOLANA_PAYER_KEY`, seed phrases, or `.env` secrets. Root `.env` is **not** loaded by `next dev`; `apps/web/.env` is.
- When the user asks to **commit** or **push** Bagwork work, follow [bagwork-git-land](../bagwork-git-land/SKILL.md) (integrate branch → develop → main).
- Do not regenerate `target/deploy/*-keypair.json` or `declare_id!` unless the user explicitly asks for new program ids.

## Already done — do not redo from scratch

- Totalis-shaped trade UI (markets, ticket, combo, portfolio, social) with Bagwork branding.
- Supabase Postgres book for **singles**. Catalog sync from Polymarket + Kalshi.
- `bagwork_vault`, `bagwork_markets`, `bagwork_combo` **built and deployed to Solana devnet** (ids below).
- Test USDC mint with faucet PDA authority; user/house/fee vaults opened; on-chain faucet + `lock_parlay` e2e (`chain_ops.status = confirmed`).
- Windows SBF toolchain extracted (platform-tools v1.48). Rebuild with `scripts/build-and-deploy-devnet.ps1`, not a fresh tools download.
- Indexer + Goldsky (2 Dec 2026): `docs/indexer.plan.md`. Supabase migrations through `005_supabase_realtime.sql`. Turbo pipeline `bagwork-solana-supabase` (mainnet instructions → `goldsky.solana_instructions`, secret `BAGWORK_POSTGRES`). Devnet chain + Polymarket/Kalshi charts/books/tape are `apps/indexer`, not Goldsky. Live markets: Supabase Realtime + `GET /api/v1/markets/{slug}/live` for chart ranges.

## Live split

| Path | Where it actually runs |
| --- | --- |
| Singles | Display = Polymarket CLOB. Fill = 1-leg RFQ into `bagwork_vault` (`placeOrder` → `acceptCombo`). `bagwork_markets` is deployed but not the live matcher. |
| Parlays | HTTP RFQ → quotes (15s) → commit/accept → `lock_parlay` on `bagwork_vault` when `SOLANA_PAYER_KEY` and `NEXT_PUBLIC_USDC_MINT` are both set. |
| Chain mode | `apps/web/src/lib/chain.ts` `chainStatus()`. Paper until payer **and** mint exist. `/api/vault` returns `mode: "devnet"` when ready. |
| Venue data (charts, books, tape) | `apps/indexer` → Supabase `public` (`candles`, `book_snapshots`, `venue_trades`). Next.js reads Postgres; browser Realtime for live books/tape. |
| Devnet program logs | `apps/indexer` Solana RPC → `public.chain_events`. Goldsky has **no solana-devnet** dataset. |
| Mainnet program logs | Goldsky Turbo `solana.instructions` → Supabase `goldsky.solana_instructions` (secret `BAGWORK_POSTGRES`, direct `db.<ref>.supabase.co`). Idle until programs exist on mainnet. |

## Devnet ids (do not rotate)

| Program | Id |
| --- | --- |
| Vault | `GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv` |
| Markets | `GHdTxQepFjVLxztDxJtaVAmaygtmafZ9KzrJ5RfDk6A7` |
| Combo | `6w31dMzEYoqeMFSbFdBrfHbNArwUZPCYQjKLaPAfdhJa` |
| Test USDC | `7bEkF8uXGTsS6HHHymVqefvMNMcSuvcf4T6hgXUWQiFN` |

Payer pubkey (not secret): `8S7wsCxp2HPupeKRYLbgobK1gToVV8MDqFQ9LeJ9eY7t`. Cluster `https://api.devnet.solana.com`. App port **3847**.

## Still open

- **Hackathon E2E:** `docs/hackathon-complete.plan.md`. Judge loop is live in the Combo rail (`DemoStrip`) + `GET /api/v1/health` + `npm run smoke` (payer lock + void settle). Still need Helius in a live room, Privy/Phantom sign-in, and a video. Do not start `bagwork_markets` CLOB or mainnet this week.
- **Parity:** `docs/totalis-parity.plan.md`. Phase 0–3 in the app: venue-only books; Buy/Sell on a ticket is a 1-leg vault RFQ (does not write the Polymarket chart); Privy/injected wallet signs faucet, Combo lock, and withdraw. Phase 4 (`bagwork_markets` CLOB) is later.
- Public RPC `--use-rpc` program writes get HTTP 429. Deploy with `--use-quic`.
- Goldsky Turbo `bagwork-solana-supabase` is configured; idle until the same program ids are on **mainnet**.
- Keep venue data live with `npm run index`. Catalog persist of ~84 markets is ~5 min on pooled Neon (row-at-a-time upserts).
- Do not use Goldsky Feeds `/polymarket/*` for charts or books (wallet CTF, not CLOB history).
- Prefer this skill, `docs/totalis-parity.plan.md`, `docs/indexer.plan.md`, and the README over `PLAN.md` when they disagree.

## Fees and vault (do not “fix” unless asked)

- Taker fee: `floor(bet_micro * 100 / 10000)` (1%). Odds apply to **net** stake.
- Profit fee: 1% of winner profit. Bet $1–$1000. Legs 1–5, one outcome per question.
- Vault PDAs: `["vault", owner]`, tokens `["tokens", owner]`, faucet `["faucet"]`.
- House/fee signers are derived from the payer (`bagwork-house` / `bagwork-fee` seeds). `HOUSE_ID` `00000000-0000-4000-8000-0000000000a1`.
