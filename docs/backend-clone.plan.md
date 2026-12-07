# Bagwork backend clone of Totalis Solana

Source of truth, in this order:

1. Local Totalis docs: `C:\Users\Omen\Desktop\docs-main\solana\`
2. Live public API: `https://api.totalis.trade/markets`
3. REA browser captures of `https://app.totalis.trade/` (UI flow only; their program ELF is not on disk)
4. Bagwork programs in `programs/` — **do not call** Totalis program `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme`

`C:\Users\Omen\Desktop\rea-main` is the REA toolkit, not a Totalis dump. Use the REA MCP against the live app and public docs, not that repo as if it contained Totalis bytecode.

## Product split (unchanged)

- **Singles** = Polymarket CLOB prices + Bagwork Solana book (Totalis uses Hyperliquid HIP-4 here).
- **Parlays** = Totalis Solana product: Kalshi ticker or Polymarket `condition_id` + side → RFQ → vault lock → venue settlement.

## Status machine (from `solana/guides/lifecycle.mdx`)

```
quote request (active)
  → quotes (pending, 15s)
  → commit (accepted, maker has 5s)
  → confirmed (funding)
  → executed (on-chain lock)
  → settled | bought_back | cancelled | expired
```

Commit holds funds off-chain. Maker confirm + `lock_parlay` moves them on-chain in one instruction. Settlement is one of three paths: every leg wins, any leg loses, a leg voids.

## Money (from `solana/limits-and-fees.mdx`)

```
taker_fee    = floor(bet_micro * 100 / 10000)
user_cost    = bet_micro - taker_fee
total_payout = user_cost * payout_odds
mm_risk      = total_payout - user_cost
profit_fee   = floor(winner_profit * 100 / 10000)
```

Odds apply to **net stake**, never gross. Bet 1–1000 USDC. Legs 1–5. No overlapping `exclusion_keys`. Quote validity 15s. Request expiry 90s. Maker confirm 5s.

## On-chain (Bagwork vault, same balances as Totalis)

Program `bagwork_vault` `GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv`:

| Totalis step | Instruction |
| --- | --- |
| Fund | `open_vault`, `faucet` / `deposit` |
| Maker confirm | `lock_parlay(stake, collateral)` |
| Resolve | `settle(0 win, 1 lose, 2 void, stake, payout)` |

Gross / locked / free. Withdrawals only spend free. Cluster for this work: **Solana devnet** (public test cluster; Solana “testnet” has no Circle USDC). Switch `NEXT_PUBLIC_SOLANA_CLUSTER=devnet`.

## Data (Neon)

Postgres is the RFQ book and catalog. `DATABASE_URL` must be a Neon pooled URL. Local PGlite stays the fallback when it is empty.

Tables beyond `001_init.sql`:

- `quote_requests` — id, user, version, status, bet, expires_at, legs, book_seq
- `quotes` — id, request_id, maker, payout_odds, user_cost, total_payout, expires_at, status
- `chain_ops` — rfq_id, instruction, signature, cluster, status

Indexer writes Polymarket/Kalshi markets and later cranks `settle`.

## API surface (Bagwork prefixes, Totalis shapes)

| Totalis | Bagwork |
| --- | --- |
| `GET /markets` | existing board + venue meta |
| `POST /v1/quote-requests` | `POST /api/v1/quote-requests` |
| `GET /v1/quote-requests/:id` | `GET /api/v1/quote-requests/:id` |
| `POST /v1/quote-requests/:id/commit` | `POST /api/v1/quote-requests/:id/commit` |
| `POST /v1/vault/deposit` | `POST /api/deposit` then on-chain deposit |
| combo UI | keeps `/api/combos/quote` as a thin adapter over the v1 RFQ |

## Sign-in required (blocked without these)

1. **Neon** — create/open a project, paste the pooled `DATABASE_URL` into `apps/web/.env`. Neon MCP is not connected in this session.
2. **Privy** — `NEXT_PUBLIC_PRIVY_APP_ID` + `PRIVY_APP_SECRET` with Solana embedded wallets.
3. **Solana deployer** — `~/.config/solana/id.json` with **devnet SOL** so we can `anchor deploy` vault/markets/combo and a test USDC mint. Airdrop: `solana airdrop 2 --url devnet`.
4. Optional: Phantom/Backpack on **devnet** to exercise Enable trading.

Until 1–3 exist, RFQ and settlement run against PGlite and paper cash. They are not a 1:1 chain clone.

## Work order

1. Fee math + tests.
2. `002_rfq.sql` + quote-request/commit routes + combo adapter.
3. Exclusion keys in venue meta (`fam:source:externalId`).
4. Neon migrate when `DATABASE_URL` is set.
5. SDK `lock_parlay` / `settle` builders; indexer writes `chain_ops`.
6. End-to-end: sign in → faucet → two-leg combo → executed → settle crank.
