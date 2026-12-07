# Bagwork rebuild plan

**Current runtime (Dec 2026):** programs and test USDC are on Solana **devnet**; parlays `lock_parlay` on-chain when `apps/web/.env` has payer + mint. Singles match on **Supabase Postgres**. **Parity plan (do this next):** `docs/totalis-parity.plan.md`. Indexer: `docs/indexer.plan.md`. Goldsky Turbo YAML: `infra/goldsky/bagwork-solana-supabase.yaml` (mainnet chain ingest). Devnet chain + venue charts/books are `apps/indexer`. Handoff: `.cursor/skills/bagwork-project-state/`. DB setup: `docs/supabase-mcp-setup.md`.

Bagwork is a Solana rebuild of the public Totalis trading app: the marketing site, the markets board, single-outcome tickets, and combos. Settlement is specified as Anchor programs. The running app uses the same rules against Postgres so the interface can be traded without a validator.

## What the public product is

Totalis, from its docs and the app, is two products on one interface.

**Singles.** A HIP-4 outcome market. Each outcome has its own book. Prices are shown as a chance and as a cents price. Buy and sell, with a market ticket, quick sizes, and a path into a combo.

**Combos.** Two to five outcomes, at most one from each question, one stake, one payout. A combo pays only if every leg wins. The taker requests a quote. Makers answer with a payout, not a probability. The taker takes the best. The position sits in a vault until the legs resolve, or until the taker cashes out early.

On Hyperliquid, singles trade on HyperCore and combos settle in a HyperEVM vault that reads HIP-4 results. Totalis also documents a Solana parlay API over outside venues. Bagwork keeps the app and the combo rules, and puts both the book and the vault on Solana.

The public order-book server (`totalistrading/order_book_server`) is a Hyperliquid L2/L4 WebSocket: snapshots, per-block diffs, price-time levels, and a bounded subscription fanout. Bagwork does not replay that node. It keeps the part the ticket needs: a price-time book, a touch, and prints.

## Collateral

A maker who quotes a payout of P against a stake S can lose P − S if the combo wins, because they keep S and pay P.

If two combos cannot both win, adding those losses double-counts. "Cannot both win" means they pick different outcomes of the same question. The requirement is the heaviest set of combos that can win together.

That search is exact for 12 positions (`2^12`) in `src/lib/collateral.ts` and in `programs/bagwork-combo`. Larger books fall back to the sum, which over-locks and is safe. The landing page runs the same function: opposite BTC outcomes stay at $180, independent markets go to $360.

## On-chain programs

`bagwork_markets` (`GHdTxQepFjVLxztDxJtaVAmaygtmafZ9KzrJ5RfDk6A7`)

- A market is 2–8 outcomes and a book of 16 bids and 16 asks.
- Traders deposit SPL USDC into the market vault. Cash and shares are then an internal ledger backed by that token account.
- `mint_set` spends `qty` micro-USDC and credits `qty` shares of every outcome. A resolved winner redeems 1:1. Losers redeem nothing.
- `place_order` locks cash for a bid or shares for an ask, then settles only a cross where both sides belong to that trader.
- `match_orders` names the bid trader and the ask trader and settles one crossing pair on the same outcome. The seller is paid and the buyer receives the shares. A price improvement is refunded to the bidder.

`bagwork_combo` (`6w31dMzEYoqeMFSbFdBrfHbNArwUZPCYQjKLaPAfdhJa`)

- A maker vault and a taker cash account.
- `open_combo` refuses two legs from one market, requires the payout to exceed the stake, and sets `reserved` to `worst_case` over the new combo plus the remaining accounts (the maker's open book).
- `settle` reads each leg's market account, which must be owned by `bagwork_markets`, and checks the resolved winner byte. All legs winning pays the taker the payout. Any miss returns the stake to the maker's free cash.

Deploy target is Solana localnet, then devnet. The program ids above are the ones declared in `Anchor.toml`.

## The running book

Postgres on **Supabase** (pooled `DATABASE_URL` in `apps/web/.env`, or local PGlite when empty) stores questions, outcomes, candles, the house inventory, user shares, resting orders, fills, combos, sessions, and the weekly board.

`src/lib/engine.ts` is the live matcher:

- Outcome prices in a question sum to 1000 tenths of a cent.
- A buy walks resting asks, then house size at the touch. The house mints a complete set if it is short.
- After a print, that outcome's price steps and the others give the difference back.
- A limit that does not cross rests. Cancel returns locked cash or shares.
- A sell cannot exceed the shares held.

`src/lib/pricing.ts` asks three makers (Keel, Northline, Sable) for a payout. Vig is a haircut on the fair payout `stake / joint chance`. The taker fee is 1% of stake, on top. Cash out is 94% of `payout × current joint chance`.

The first request creates `migrations/001_init.sql` if needed, then loads open Polymarket and Kalshi events, their prices, and the logos those venues publish. Paper trades move those prices locally. Sessions expire after 30 days.

## The interface

The landing follows the public marketing page, under the Bagwork name and on Solana: hero, category tiles, the five combo steps, book plus vault, the shared-collateral section, and "combos for every app."

The app follows the trading page: top nav, category strip, featured market with a history, weekly prize, combo suggestion, market grid, market ticket (buy/sell, market/limit, sizes, sign-in, build a combo), crypto ladders, the esports list, and the combo slip with competing quotes.

Sign-in is a paper wallet. Deposit adds paper USDC and says so. There is no card form and no request for a real key.

## What is intentionally not copied

- HyperCore, HyperEVM, and HIP-4 precompiles. Replaced by the two Solana programs.
- The production RFQ websocket, API keys, and wallet session signatures. The app uses HTTP and an httpOnly session.
- Real USDC, real teams' logo files, and the Totalis name.
- Exact worst-case search past 12 open combos. The fallback is the sum.

## Sources

Public docs at `https://docs.totalis.trade`, the order book server at `https://github.com/totalistrading/order_book_server`, and the product screens. The Paper design connection was unavailable, so the screens were matched from the captured product UI rather than from a design file.
