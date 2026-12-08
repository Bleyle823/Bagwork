# Bagwork indexer plan

Production-grade indexing for a Totalis-shaped trade UI, with Polymarket/Kalshi live market data and Bagwork Solana as the cash + parlay settlement layer. Postgres is the serving store. StreamingFast **Substreams** (Postgres sink) is the chain ingest for devnet (and mainnet when programs deploy there). This file is the contract; code follows it.

Do not send transactions to Totalis program `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme`. Do not invent 24h movers or OI.

## 1. What Totalis actually indexes vs what Bagwork must

Totalis docs (`C:\Users\Omen\Desktop\docs-main\solana`) describe **four channels**, not one indexer:

| Channel | When | Guarantee | Bagwork equivalent |
| --- | --- | --- | --- |
| SSE quote streams | Pre-commit pricing | Live only, `last_event_id` resume | In-process RFQ poll + `quote_requests` / `quotes` in Postgres. |
| WebSocket `rfq:{id}`, `mm:quotes:{mm}` | Post-commit lifecycle | Live only, no replay | Later: `LISTEN/NOTIFY` or SSE on `combo_positions` / `chain_ops`. Indexer writes the rows the socket would push. |
| Webhooks (HMAC, retry, DLQ) | Durable post-trade | At-least-once | `chain_ops` + Substreams tables are the system of record. Webhooks are a future HTTP fan-out. |
| REST reads | Any time | Current truth | Next.js reads **only Postgres public schema**. Never Substreams sink tables directly on the hot path; use `public.chain_*` views and venue tables. Never Gamma or CLOB on the request hot path after the first paint. |

Totalis REST surfaces that must stay fast from Postgres:

| Totalis | Fields that imply stored rows | Bagwork today | Indexer target |
| --- | --- | --- | --- |
| `GET /markets`, `GET /markets/{ticker}` | Catalog, exclusion keys, live prices, venue ids | Gamma + Kalshi poll every 60s into `questions` / `outcomes`; books stuffed in `questions.meta` JSON; history only for featured, `interval=1d`, last 48 pts | Dedicated `book_snapshots`, `venue_trades`, full `candles` with real timestamps, featured + visible markets at 1–2s |
| `GET /v1/portfolio` | Cash, status counts, deposited USDC (not mark-to-market) | `accounts.cash_micro` + in-memory portfolio join | Keep cash as vault/book truth; add `pnl_daily` so the desk does not rescan all fills |
| `GET /v1/vault` | Gross, locked, free, mint | On-chain vault + `chain_ops` | `chain_events` confirms faucet/deposit/lock/settle; reconcile `chain_ops.signature` |
| `GET /v1/wallet` | `usdc_balance + vault_balance - locked_amount` | Session cash only | Same math from `accounts` + open combo locks; on-chain vault totals from `public.chain_vault_balances` |
| `GET /v1/pnl?period=1D\|1W\|1M\|ALL` | **Realized** P&L per day | Computed from fills at read time; trader chart is a running sum of buy/sell notionals | `pnl_daily` rollup from fills **and** settled combos |
| `GET /v1/rfqs` | Status, quotes, settle tx, per-leg outcome | `quote_requests`, `quotes`, `combo_positions`, `chain_ops` | Indexer confirms signatures, crank settle, store `settle_signature` |
| Leaderboard / social | Not in Totalis public API; UI still needs it | `rankTraders` correlated subqueries per account | `trader_stats` view + `pnl_daily`; include combo P&L |
| Tape / buys / sells | Fills | `fills` from Postgres matcher; CLOB tape not stored | `venue_trades` (Polymarket/Kalshi prints) **plus** local `fills` |
| Charts | Totalis markets are Kalshi/Polymarket odds | Chart already time-based **if** points carry `ts`; featured history is truncated | CLOB `prices-history` + Kalshi candlesticks + WS last trade appended to the current minute |

Totalis does **not** run an on-chain CLOB for singles in the docs we have. Bagwork singles are Polymarket CLOB for **display** and Postgres for **cash**. Indexing must therefore have two planes.

## 2. Two planes (this is the architecture)

```
                    ┌─────────────────────────────────────────────────────────┐
  Venue plane       │ Polymarket Gamma catalog                                │
  (odds, charts,    │ Polymarket CLOB REST + WS  ──► apps/indexer ──► Postgres    │
   books, tape)     │ Kalshi trade-api REST                                   │
                    └─────────────────────────────────────────────────────────┘
                                         │
                                         ▼
                    ┌─────────────────────────────────────────────────────────┐
                    │ Postgres (serving store)                                    │
                    │ public.*  ← Next.js, RFQ, matcher, portfolio, charts    │
                    │ substreams.* ← Substreams db_out sink                   │
                    │ public.chain_* views for read path                      │
                    └─────────────────────────────────────────────────────────┘
                                         ▲
                    ┌─────────────────────────────────────────────────────────┐
  Chain plane       │ Substreams `bagwork-chain` on solana-devnet (now)       │
  (vault, combo,    │ Same package + network when programs move to mainnet    │
   test USDC)       │ Optional RPC poller → chain_events for lightweight log  │
                    └─────────────────────────────────────────────────────────┘
```

**Hot path rule:** `/markets`, `/markets/[slug]`, portfolio, leaderboard, charts, order book read Postgres. Venue indexer + Substreams sink write Postgres. Neither sits on a user click.

## 3. Substreams + Postgres tandem

### 3.1 Module and sink

Package: `infra/substreams/bagwork-chain/` (`substreams.yaml`, Rust `map_events` → `db_out`).

- Network: `solana-devnet` today; switch endpoint + `initialBlock` when programs deploy elsewhere.
- Filter: the three **deployed** program ids (vault, markets, combo).
- Sink: Postgres schema `substreams` via StreamingFast SQL sink (`schema.sql` + migration `006_substreams_chain.sql`).
- Serving layer: `public.chain_vault_balances`, `chain_leaderboard`, `chain_checkpoint`, etc.

Build locally: `substreams build` in `bagwork-chain/`. Operate hosted sink or self-run `substreams-sink-sql` per `bagwork-chain/README.md`.

### 3.2 Connection split (Postgres)

| Client | Postgres host | Why |
| --- | --- | --- |
| Next.js (`apps/web`) | **Pooled** (`-pooler`) `DATABASE_URL` | Short queries |
| `apps/indexer` | Pooled OK for venue upserts | Long-lived worker |
| **Substreams SQL sink** | **Session pooler** port **5432** (not transaction pooler 6543) with role `substreams_sink` | Supabase IPv4 pooler; see README |
| Schema / views | Direct or pooler | `006_substreams_chain.sql` |

Never commit sink passwords or `SUBSTREAMS_API_KEY`.

### 3.3 Reconcile `chain_ops`

```
chain_ops.signature  ──join──  substreams.* instruction tables (decoded)
chain_ops.signature  ──join──  chain_events.signature  (optional RPC poller)
```

`apps/indexer` `indexChain()`:

1. Confirms `submitted`/`paper` ops when signature appears in Substreams vault/combo tables.
2. Unless `BAGWORK_CHAIN_SOURCE=substreams`, also polls RPC → `chain_events` for a lightweight confirmation log.

Vault PDA math stays in `apps/web/src/lib/chain.ts`. Indexer does not re-derive house keys.

## 4. Exhaustive row list (what must live in Postgres)

### 4.1 Venue catalog (already exists, keep)

`questions`, `outcomes` — title, slug, category, venue `source`, `external_id`, `closes_at`, volume, featured, exclusion keys in `meta`, token ids / tickers in `meta.venues`.

Refresh: 30–60s catalog (Gamma + Kalshi events). Prices on this tick are a fallback; live mid comes from the book plane.

### 4.2 Charts (Polymarket.com / Kalshi.com shape)

`candles (outcome_id, ts, price_tenths)` stays the serving series. Time-based x-axis already exists in `frameChart` **when points include `ts`**. Truncating history to 48 equal-spaced numbers is what made charts look fake.

Sources:

| Venue | History | Live append | Resolution notes |
| --- | --- | --- | --- |
| Polymarket | `GET clob.polymarket.com/prices-history?market={tokenId}` | CLOB WS `last_trade_price` + `price_change` → current minute bucket | `interval` ∈ `1h,6h,1d,1w,1m,max`. `fidelity` is **minutes**, floor 1. `interval=max` + `fidelity=1` returns **[]**. For ALL use `startTs/endTs` or coarser fidelity. Sub-minute history does not exist; WS is the only finer grain. |
| Kalshi | `GET …/series/{series}/markets/{ticker}/candlesticks?start_ts&end_ts&period_interval=` | REST last price / orderbook mid every 2s on visible markets | `period_interval` 1 / 60 / 1440. Max 5000 periods/request (~3.5 days of 1m). Older settled markets move to `/historical/markets/{ticker}/candlesticks`. |

Serving query: last N points in the selected window (`1H 6H 1D 1W ALL`), cap ~1500 points per outcome so SVG stays cheap. Downsample ALL with `date_trunc('hour')` or stride.

UI: the dummy `1D ▾` on the market page becomes a real range control. Changing range refetches Postgres, not CLOB.

### 4.3 Order book (display)

`book_snapshots (outcome_id, venue, token_id, captured_at, bids jsonb, asks jsonb, mid_tenths)` — **one latest row per outcome** (upsert). Not a full L2 archive (that is terabytes). Optional `book_levels_history` later for research, sampled every 30s, TTL 7 days.

Sources:

| Venue | Endpoint | Mapping |
| --- | --- | --- |
| Polymarket | REST `/book?token_id=` and WS `event_type=book` | bids/asks `{price,size}` → tenths + micro qty. Mid = (best bid + best ask) / 2. |
| Kalshi | `/markets/{ticker}/orderbook?depth=12` | Only bids on yes and no. A NO bid at `p` is a YES ask at `1-p`. |

Merge with Postgres resting orders (`touchLadder`) on the market page, CLOB/Kalshi first, local book second. House inventory is not venue size.

WS: `wss://ws-subscriptions-clob.polymarket.com/ws/market`, subscribe `{ type: "market", assets_ids: [...] }`, app-level `PING` every 10s. Subscribe featured + currently viewed token ids (indexer tracks a `watched_outcomes` set; API can bump `last_seen`). Cap concurrent WS assets (~80) so we do not get kicked.

### 4.4 Tape / last trade

`venue_trades (id, outcome_id, venue, side, price_tenths, size_micro, ts)` from:

- Polymarket WS `last_trade_price` (`transaction_hash` as id when present)
- Polymarket REST `/trades?asset_id=` as gap fill
- Kalshi public trades if available; otherwise mid ticks are candles only

Local Bagwork prints stay in `fills` (cash that actually moved on our book). The order-book Trades tab shows **venue** tape when present, else local fills. Never invent tape.

### 4.5 Balances

| Field | Source of truth | Indexed how |
| --- | --- | --- |
| Display cash | `accounts.cash_micro` (paper + credited faucet/deposits) | Written by web on faucet/deposit/trade |
| On-chain vault gross/locked | Vault account data | Confirmed by `chain_events` for `faucet` / `deposit` / `withdraw` / `lock_parlay` / `settle` |
| Locked parlays | `combo_positions` where status in `open,executed` | Settle crank updates status |
| Available | cash − reserved orders − open combo user_cost | Computed at read; no extra table |

Do not subtract vault `locked` on top of combo locks if they are the same USDC. Same warning as Totalis glossary.

### 4.6 P&L

Totalis: **realized only**, daily buckets, periods 1D/1W/1M/ALL. Open marks are DIY against `/markets`.

Bagwork UI also shows mark-to-market on the desk (positions × live tenths). Store both:

`pnl_daily (account_id, day, realized_micro, volume_micro, buys, sells)`

Realized:

- singles: sell notional − cost basis released (today we use sell +buy −sell notionals as a proxy; v1 keeps that and documents it)
- parlays: on settle, `credits.user - user_cost` (win), `-user_cost` (lose), `0` extra on void after refund

Unrealized stays a view: `share_positions.shares * outcomes.price_tenths / 1000` + open combo expected value at live legs.

`GET`-style portfolio series uses `pnl_daily` for the histogram and a running sum for the line. Stop scanning every fill on `/social/leaderboard`.

### 4.7 Leaderboard / social / buys / sells

`trader_stats` view (or materialized, refresh 15s in indexer):

- display_name
- realized + unrealized
- volume
- buy count, sell count
- combo count, combo pnl

`fills` already has taker_name, side, notional, price, created_at. Index `(account_id, created_at desc)` and `(question_id, created_at desc)`.

Do not seed fake leaders. Empty board is correct until there are fills.

### 4.8 RFQ / quotes / parlays

Already in `002_rfq.sql`. Indexer settle crank must:

1. Resolve each leg via Gamma/Kalshi (existing `resolveVenueLeg`).
2. Credit user/house (existing).
3. Call `settle` on-chain when `chainStatus.ready` (today it writes `chain_ops` with `signature null` / `paper` — **gap**).
4. Store `settle_signature` on `combo_positions`.

SSE for quotes stays in the web app (15s quote TTL). Indexer does not replay quotes.

### 4.9 Cursors and health

`indexer_cursors (name, value, updated_at)` — per program last signature, per token last history ts, WS session id.

Log JSON per tick: `{ stored, books, candles, chain, settled, ws, lag_ms }`. Alert if `lag_ms` > 15s on featured books.

## 5. Live UX (tiny details)

Polymarket.com: range chips, step-line probability, live last point equals the ticket %, order book updates without reload, tape on the right, volume 24h from catalog.

Kalshi.com: same plus series-level candlesticks; book is yes/no reciprocal.

Bagwork:

1. Featured board chart uses timestamped candles, not `[price]` arrays (already wired on `/markets`; keep it).
2. Market page range `1H / 6H / 1D / 1W / ALL` is a client control. Poll `/api/v1/markets/{slug}/live?range=` every **2s**.
3. `withLivePrice` already pins the line to current `priceTenths`. Indexer must update `outcomes.price_tenths` from mid/last trade so the pin moves.
4. Book component is client-side; feed it polled snapshots.
5. Do not interpolate missing hours into fake slopes. SVG step path already staircases.
6. 24h volume stays `questions.volume_micro` from Gamma/Kalshi, never a made-up mover list.
7. Board carousel only has history for the **featured** id (current). Indexer backfills history for every outcome with a token/ticker so sliding to another card is not a flat line.
8. Compact charts on cards: last 1D, max ~80 points.

## 6. SLAs and rate limits

| Data | Freshness | How |
| --- | --- | --- |
| Featured + watched books / mids | ≤ 2s | CLOB WS; Kalshi REST 2s |
| Other catalog mids | ≤ 15s | REST `/book` batch 6 |
| History backfill | once per outcome, then hourly catch-up | CLOB prices-history; Kalshi 1h candles |
| Catalog membership | 60s | Gamma + Kalshi events |
| Devnet chain_events | ≤ 8s | `getSignaturesForAddress` limit 40 |
| Parlay settle crank | 15s | venue resolve |
| Leaderboard / pnl_daily | 15s | SQL rollup |
| Substreams sink | StreamingFast / sink lag | `substreams.indexer_checkpoint` |

Respect CLOB and Kalshi public limits: concurrency 6, backoff on 429. WS reconnect with jitter. Never hammer Gamma `events` faster than 30s.

## 7. What we will not index (yet)

- Full L2 book history
- Polymarket on-chain CTF splits/merges on Polygon as Bagwork cash (out of scope for v1 indexer)
- Totalis program logs
- Comment threads, notifications
- Sub-minute historical candles (impossible from CLOB REST)
- Mainnet USDC until programs are deployed there

## 8. Implementation phases

**Phase A (this change):** schema `003_indexer.sql` + `006_substreams_chain.sql`; venue history + Kalshi books/candles; persist book_snapshots + venue_trades; getCandles window; live poll API + range chips; Substreams `bagwork-chain` + Postgres sink; optional RPC `chain_events`; pnl_daily + trader_stats; settle crank still paper unless chain client is imported carefully (indexer should not load Next.js).

**Phase B:** CLOB WS in indexer; watched-outcome set from live API; on-chain settle from indexer using a small chain helper (no engine re-export).

**Phase C:** `LISTEN/NOTIFY` or SSE for RFQ/position events (Totalis websocket clone); Substreams redeploy on mainnet program ids.

**Phase D:** Materialized leaderboard, book history TTL, Feeds optional wallet widget.

## 9. Files

| Path | Role |
| --- | --- |
| `docs/indexer.plan.md` | This plan |
| `migrations/003_indexer.sql` | Postgres schema |
| `infra/substreams/bagwork-chain/` | Substreams package + operator README |
| `migrations/006_substreams_chain.sql` | Sink tables + `public.chain_*` views |
| `apps/indexer/src/*` | Venue + chain workers |
| `apps/web/packages/venues` | History/book/candlestick adapters |
| `apps/web/src/app/api/v1/markets/[slug]/live` | 2s poll payload |
| `apps/web/src/components/trade/market-live.tsx` | Live chart + book |

## 10. REA

REA `list_browser_targets` against `127.0.0.1:9222` was unreachable in this session (no Chrome debug port). Venue APIs were taken from current Polymarket CLOB and Kalshi public docs, not from a live DOM scrape. Re-run REA against polymarket.com / kalshi.com when a debug Chrome is up if the public WS payload changes.

## 11. Security

Never print `DATABASE_URL`, `SUBSTREAMS_API_KEY`, sink DB passwords, or `SOLANA_PAYER_KEY`.
