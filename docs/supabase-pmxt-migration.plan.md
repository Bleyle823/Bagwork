# Bagwork: Supabase + PMXT migration plan

**Goal:** Move hosted Postgres from Neon to Supabase, route all Polymarket/Kalshi market data through [PMXT](https://pmxt.dev) (hosted API or local sidecar), and keep Bagwork’s existing trade UI (charts, order book, board, combo flow) unchanged visually.

**References:** `pmxt-mcp-main` (agent tools), `pmxt-main` (`pmxtjs` SDK + `watchOrderBook`), `PMXT-Widgets-main` (lightweight-charts patterns; Bagwork keeps its SVG `ChanceChart`).

---

## Phase 0 — Prerequisites (you)

| Item | Action |
|------|--------|
| Supabase MCP | In Cursor: connect **Supabase** MCP (`https://mcp.supabase.com/mcp?...`) and complete OAuth when prompted. This session could not complete MCP auth from the T3 harness. |
| Supabase project | Create a project; copy **pooled** connection string (Transaction mode, port 6543) for `DATABASE_URL` and **direct** (`db.<ref>.supabase.co:5432`) for migrations + Goldsky JDBC. |
| PMXT | Set `PMXT_API_KEY` from [pmxt.dev/dashboard](https://pmxt.dev/dashboard), or run pmxt core locally and set `PMXT_API_URL=http://localhost:3847`. |
| Goldsky | After Supabase URL is in `DATABASE_URL`, run `node scripts/goldsky-postgres-secret.mjs` (renamed from neon helper). Secret name stays `GOLDSKY_POSTGRES_SECRET=BAGWORK_POSTGRES` (or keep `BAGWORK_NEON` for zero YAML churn). |

---

## Phase 1 — Database (Neon → Supabase)

Bagwork already uses plain Postgres (`pg` + SQL migrations). **No ORM lock-in.**

1. **Apply migrations** on Supabase (direct connection): `001_init.sql` … `004_maker.sql` under `migrations/` (mirror in `apps/web/migrations/`).
2. **Point app:** `apps/web/.env` → `DATABASE_URL=<supabase-pooled-uri>`. Empty URL still uses PGlite for local-only dev.
3. **Goldsky sink:** Strip `-pooler` / use direct host in JDBC secret (same logic as Neon; Supabase pooler host differs — script uses generic URL parsing).
4. **Optional Supabase Realtime:** Publish `book_snapshots`, `candles`, `venue_trades` for push instead of 2s poll on `/api/v1/markets/[slug]/live` (Phase 4).

**Out of scope:** Moving Solana programs or changing `goldsky.solana_instructions` schema.

---

## Phase 2 — PMXT data plane (replace direct venue HTTP)

**Today:** `@bagwork/venues` calls `gamma-api.polymarket.com`, `clob.polymarket.com`, Kalshi REST, and indexer opens `wss://ws-subscriptions-clob.polymarket.com`.

**Target:** `pmxtjs` (`Polymarket` / `Kalshi` clients) for:

| Capability | PMXT method | Bagwork surface |
|------------|-------------|-----------------|
| Order book | `fetchOrderBook(outcomeId)` | `loadClobBook` / `loadKalshiBook`, indexer hot books |
| History | `fetchOHLCV(outcomeId, { resolution, start, end })` | `loadHistory*`, candles in DB |
| Settlement | `fetchMarket` / market status on unified shape | `resolveVenueLeg` |
| Catalog | `fetchEvents({ tags, series, limit, status: 'active' })` | `loadVenues` |
| Live stream | `watchOrderBook`, `watchTrades` | indexer `pmxt-watch` (replaces raw CLOB WS) |

**ID mapping:** PMXT `outcomeId` is Polymarket **CLOB token id** and Kalshi **market ticker** — same fields Bagwork already stores as `tokenId` / `marketTicker`.

**Env:** `PMXT_API_KEY`, optional `PMXT_API_URL`. If PMXT fails, legacy direct URLs remain as fallback until confidence is high.

---

## Phase 3 — Indexer + realtime UX

1. **Indexer:** Catalog tick still `loadVenues` → `persistQuestions`. Book tick uses PMXT `fetchOrderBook` (already wired via venues package).
2. **Streaming:** `apps/indexer/src/pmxt-watch.ts` subscribes via PMXT WS for tracked outcome ids; upserts `book_snapshots`, `candles`, `venue_trades` (same as `clob.ts`).
3. **Web:** `MarketLive` keeps 2s poll to `/live` until Realtime is enabled; fresher data comes from indexer writes regardless.

**Tune:** `INDEX_BOOK_MS=2000` (already in `.env.example`).

---

## Phase 4 — Frontend improvements (styling preserved)

Borrow **data patterns** from PMXT-Widgets, not their shadcn chrome:

- Map `fetchOHLCV` / live mids into existing `ChanceChart` series shape (`priceTenths`, `live` point).
- Order book: keep `OrderBook` component; ensure bid/ask levels from PMXT `OrderLevel` (`price` 0–1 → tenths).
- Optional: SSE or Supabase Realtime channel `market:{slug}` to drop polling.

---

## Phase 5 — Verification

```bash
cd C:\Users\Omen\Desktop\bagwork
# apps/web/.env: DATABASE_URL, PMXT_API_KEY, Solana devnet vars
npm install
npm run index   # INDEX_ONCE=1 smoke
npm run dev     # port 3847
npm run smoke
```

Manual: open a market page — chart range buttons, book levels, tape update without 429s from gamma/clob.

---

## Implementation checklist (this effort)

- [x] Plan doc (this file)
- [x] `pmxtjs` + `@bagwork/venues` PMXT bridge (books, OHLCV, resolve, catalog path)
- [x] Indexer PMXT watch (optional when `BAGWORK_PMXT_WATCH=1`)
- [x] `.env.example` + Goldsky script alias for Supabase
- [ ] Supabase project wired + migrations applied — see [supabase-mcp-setup.md](./supabase-mcp-setup.md) (MCP on Desktop, or `npm run db:migrate`)
- [ ] Remove legacy direct-API fallback after soak test
- [ ] Supabase Realtime (optional)

---

## Risk notes

- **Catalog shape:** PMXT events may not match every gamma filter (UCL winner, exclusion keys). Keep gamma fallback until catalog parity is verified.
- **Rate limits:** PMXT hosted tier limits differ from raw APIs; catalog `INDEX_INTERVAL_MS=60000` reduces burst.
- **Goldsky + Supabase:** Use direct DB role for sink; app uses pooler.