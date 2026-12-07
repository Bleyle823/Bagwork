# Goldsky + Supabase Postgres

See [docs/indexer.plan.md](../../docs/indexer.plan.md) for the full contract.

## Split

| Plane | Tool | Sink |
| --- | --- | --- |
| Polymarket / Kalshi odds, books, charts, tape | `apps/indexer` | Supabase `public` |
| Bagwork programs on **devnet** | `apps/indexer` Solana RPC | Supabase `public.chain_events` |
| Bagwork programs on **mainnet** | Goldsky Turbo `solana.instructions` | Supabase `goldsky.solana_instructions` |

There is no Goldsky `solana-devnet` dataset. Applying Turbo today still validates the Postgres secret and sits idle until the same program ids exist on mainnet.

## Commands

```powershell
goldsky login
node scripts/goldsky-postgres-secret.mjs
goldsky turbo validate infra/goldsky/bagwork-solana-supabase.yaml
goldsky turbo apply infra/goldsky/bagwork-solana-supabase.yaml
goldsky turbo list
goldsky turbo inspect bagwork-solana-supabase -p
```

The postgres sink uses the **direct** Supabase host (`db.<project-ref>.supabase.co`). The app uses the **transaction pooler** in `DATABASE_URL`.

If you previously deployed `bagwork-solana-neon`, pause that pipeline after `bagwork-solana-supabase` is running.

Never print the Goldsky token, Feeds key, or database passwords.