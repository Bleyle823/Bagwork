# Indexer

Two planes into the same Postgres database. Overview: `docs/indexer.mdx`.

- **Venue:** Polymarket Gamma catalog, CLOB REST + WebSocket books/tape/history, Kalshi candlesticks and order books.
- **Chain:** Substreams package `infra/substreams/bagwork-chain` → Postgres `substreams.*` and `public.chain_*` views. This worker optionally polls RPC → `chain_events` and confirms `chain_ops` (set `BAGWORK_CHAIN_SOURCE=substreams` to skip RPC).

```powershell
npm run index
```

Uses `DATABASE_URL` from the repo root or `apps/web/.env`. Set `INDEX_ONCE=1` for a single catalog tick.
