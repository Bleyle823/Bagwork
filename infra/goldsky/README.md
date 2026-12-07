# Goldsky + Neon

See [docs/indexer.plan.md](../../docs/indexer.plan.md) for the full contract.

## Split

| Plane | Tool | Sink |
| --- | --- | --- |
| Polymarket / Kalshi odds, books, charts, tape | `apps/indexer` | Neon `public` |
| Bagwork programs on **devnet** | `apps/indexer` Solana RPC | Neon `public.chain_events` |
| Bagwork programs on **mainnet** | Goldsky Turbo `solana.instructions` | Neon `goldsky.solana_instructions` |

There is no Goldsky `solana-devnet` dataset. Applying Turbo today is still useful: it validates the Neon secret and sits idle until the same program ids exist on mainnet.

## Commands

```powershell
goldsky login
node scripts/goldsky-neon-secret.mjs
goldsky turbo validate infra/goldsky/bagwork-solana-neon.yaml
goldsky turbo apply infra/goldsky/bagwork-solana-neon.yaml
goldsky turbo list
goldsky turbo inspect bagwork-solana-neon -p
```

The postgres sink uses the **direct** Neon host (not `-pooler`). Next.js keeps using the pooled `DATABASE_URL`.

Never print the Goldsky token, Feeds key, or `DATABASE_URL`.
