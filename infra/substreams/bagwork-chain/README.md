# Bagwork chain Substreams

Solana **devnet** instructions from the three Bagwork programs, mapped to Postgres `DatabaseChanges` for a Supabase sink.

| Program | Id |
| --- | --- |
| Vault | `GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv` |
| Markets | `GHdTxQepFjVLxztDxJtaVAmaygtmafZ9KzrJ5RfDk6A7` |
| Combo | `6w31dMzEYoqeMFSbFdBrfHbNArwUZPCYQjKLaPAfdhJa` |

`initialBlock` is `530237988` (about 200,000 slots before devnet head on 7 Dec 2026). Network id is `solana-devnet` (`devnet.sol.streamingfast.io:443`).

## What this stores

Decoded instructions, then the balances those arguments fully determine:

- Vault gross, locked, and faucet totals, plus deposit, withdraw, lock, cash-out, and settle history
- Parlay locks (stake, collateral, taker fee) and cash-out / settle PnL where the instruction args include the amounts
- Market creates, trader cash (deposits, withdraws, buy locks, complete-set mints), open order **intents**, match events, resolves, redeems
- Combo vault cash, open combos, legs, and settle markers
- Failed instructions that touch these programs, with the program log line when Solana included one
- `trader_stats` and `platform_stats` (volume, fees, realized PnL that the args can prove)
- `indexer_checkpoint` last slot. The sink's own cursor table is what makes a restart resume.

## What this does not store

These are not on the Bagwork programs, so they stay in the app database (or do not exist yet):

- Usernames, avatars, and other profile fields
- Polymarket / Kalshi books, candles, and venue tape
- A search index over market text
- Referral or rewards balances (no such instruction)
- Share balances and average entry after `match_orders` — the fill size lives on the book account, not in the instruction data
- Which open order or parlay a later match/settle closed — those instructions do not carry the order id or parlay id
- Exact redeemable share count — `redeem` does not include the share total

`market_orders.status` stays `open`. `vault_locks.status` stays `open`. Settle and match are separate tables.

## Database

Schema `substreams` on the Supabase project `biblhapcohpvfxzerdmb`.

Hosted sink `bagwork-devnet-chain` (`deprado6d40810842905aed`) writes into schema `substreams`. The direct host `db.<ref>.supabase.co` is IPv6-only, so the runner uses the **session** pooler on port 5432 (not transaction mode on 6543).

| Field | Value |
| --- | --- |
| Host | `aws-1-eu-west-1.pooler.supabase.com` |
| Port | `5432` |
| Database | `postgres` |
| Schema | `substreams` |
| User | `substreams_sink.biblhapcohpvfxzerdmb` |
| SSL mode | `require` |

Public views: `chain_vault_balances`, `chain_checkpoint`, `chain_leaderboard`, `chain_platform_stats`, and the rest in `supabase.sql`. StreamingFast does not create the database.

## Check module output

```bash
substreams build
substreams run ./substreams.yaml db_out --network solana-devnet -s 530237988 -t +100 -o jsonl
```

That prints module output. It does not write to Supabase.
