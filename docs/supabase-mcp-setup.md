# Supabase setup (Bagwork)

Bagwork uses **plain Postgres** (`DATABASE_URL` + SQL in `migrations/`) on **Supabase**. The Next.js app uses `pg`; the market page uses **Supabase Realtime** when `NEXT_PUBLIC_SUPABASE_*` is set.

**Project (this repo):** `biblhapcohpvfxzerdmb` — API URL `https://biblhapcohpvfxzerdmb.supabase.co`

## Connection strings

| Use | Where |
| --- | --- |
| **App + indexer** (`DATABASE_URL`) | Dashboard → Database → **Transaction** pooler, port **6543** |
| **Migrations script** | Direct: `db.biblhapcohpvfxzerdmb.supabase.co:5432` or pooler |
| **Goldsky JDBC** | Direct host via `DATABASE_URL_DIRECT` or `node scripts/goldsky-postgres-secret.mjs` |

Paste pooler and keys into **`apps/web/.env`** only (never commit).

## Option A — Supabase MCP (Cursor)

Namespace: **Supabase** plugin (`plugin-supabase-supabase`). Requires Desktop auth.

1. `list_projects` → `project_id` **`biblhapcohpvfxzerdmb`**
2. `list_migrations` → expect `bagwork_001_init` … `bagwork_005_supabase_realtime`
3. If missing, `apply_migration` with SQL from [`migrations/`](../migrations/) (names: `bagwork_001_init`, …, `bagwork_005_supabase_realtime`)
4. `get_project_url` → `NEXT_PUBLIC_SUPABASE_URL`
5. `get_publishable_keys` → `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable or legacy anon; not service_role)
6. `get_advisors` (security) after RLS changes
7. You → Dashboard → copy **pooled** `DATABASE_URL` into `apps/web/.env`

If `bagwork_004_maker` fails with a migration version collision, run its SQL via `execute_sql` (see repo `004_maker.sql`).

## Option B — Local script

```powershell
cd C:\Users\Omen\Desktop\Bagwork-main
# apps/web/.env: DATABASE_URL=...
npm run db:migrate
```

Applies `001_init.sql` through `005_supabase_realtime.sql` idempotently.

## Realtime

Migration `005_supabase_realtime.sql` adds `book_snapshots`, `venue_trades`, and `candles` to `supabase_realtime` with **anon SELECT** policies. Without `NEXT_PUBLIC_SUPABASE_*`, [`MarketLive`](../apps/web/src/components/trade/market-live.tsx) falls back to 3s HTTP polling.

## Verify

```powershell
$env:INDEX_ONCE="1"
npm run index
npm run dev
```

Open a market page — book/tape should update via Realtime when env is set.

## Goldsky

```powershell
$env:GOLDSKY_POSTGRES_SECRET="BAGWORK_POSTGRES"
node scripts/goldsky-postgres-secret.mjs
```

Uses `DATABASE_URL` or `DATABASE_URL_DIRECT` from `.env` / `apps/web/.env`.