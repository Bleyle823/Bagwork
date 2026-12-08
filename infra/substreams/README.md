# Bagwork Substreams

Chain indexing for Bagwork Solana programs uses [StreamingFast Substreams](https://substreams.streamingfast.io/) with a Postgres sink — not Goldsky.

| Package | Role |
| --- | --- |
| [`bagwork-chain/`](bagwork-chain/) | Devnet `map_events` → `db_out` → schema `substreams` |

Apply Postgres DDL with migration `006_substreams_chain.sql` (or run `bagwork-chain/supabase.sql` on Supabase for sink role setup). Build and operate the module per [`bagwork-chain/README.md`](bagwork-chain/README.md).

**Venue data** (Polymarket/Kalshi books, candles, tape) stays in `apps/indexer` → `public.*`. **Chain state** (vault balances, locks, combo legs, leaderboard) comes from Substreams → `substreams.*` and `public.chain_*` views.