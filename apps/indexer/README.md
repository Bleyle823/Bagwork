# Indexer

Two planes into the same Supabase Postgres database. Plan: `docs/indexer.plan.md`.

- **Venue:** Polymarket Gamma catalog, CLOB REST + WebSocket books/tape/history, Kalshi candlesticks and order books.
- **Chain (devnet):** `getSignaturesForAddress` on the three Bagwork programs → `chain_events`. Goldsky Turbo covers **mainnet** later (`infra/goldsky/`).

```powershell
npm run index
```

Uses `DATABASE_URL` from the repo root or `apps/web/.env`. Set `INDEX_ONCE=1` for a single catalog tick.
