# Supabase setup (Bagwork)

Bagwork uses **plain Postgres** (`DATABASE_URL` + SQL in `migrations/`). Supabase is a drop-in replacement for Neon.

## Connection strings

| Use | Supabase dashboard |
|-----|-------------------|
| **App** (`apps/web/.env` → `DATABASE_URL`) | Settings → Database → **Connection string** → **Transaction** pooler, port **6543** |
| **Migrations / Goldsky JDBC** | **Direct** connection, host `db.<project-ref>.supabase.co`, port **5432** |

The Next.js app and indexer use the **pooled** URL. Goldsky’s postgres sink needs the **direct** host (see `scripts/goldsky-postgres-secret.mjs`).

## Option A — Cursor Supabase MCP (Desktop)

Open the **Bagwork** folder in Cursor (where the Supabase plugin is authenticated), then ask the agent to:

1. `list_projects` → pick `project_id`
2. `list_migrations` → see what’s already applied
3. For each missing migration, `apply_migration` with the SQL from:
   - [migrations/001_init.sql](../migrations/001_init.sql)
   - [migrations/002_rfq.sql](../migrations/002_rfq.sql)
   - [migrations/003_indexer.sql](../migrations/003_indexer.sql)
   - [migrations/004_maker.sql](../migrations/004_maker.sql)

Names: `bagwork_001_init`, `bagwork_002_rfq`, etc.

4. Set `DATABASE_URL` in `apps/web/.env` to the **pooled** URI (do not commit).

**Note:** T3 Code cloud agents often cannot reach Supabase MCP OAuth; Desktop Cursor with the plugin works.

## Option B — Local script

After `DATABASE_URL` points at Supabase (pooled or direct):

```powershell
cd C:\Users\Omen\Desktop\bagwork
npm run db:migrate
```

Idempotent: safe to re-run.

## Verify

```powershell
$env:INDEX_ONCE="1"
npm run index
npm run dev
```

First HTTP request also bootstraps schema if tables were empty.

## Goldsky

```powershell
$env:GOLDSKY_POSTGRES_SECRET="BAGWORK_POSTGRES"
node scripts/goldsky-postgres-secret.mjs
```

Uses `DATABASE_URL` from `.env` / `apps/web/.env` (direct host derived automatically).