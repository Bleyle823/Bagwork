# Bagwork (scaffold)

This repository is a **structural scaffold** for [Bagwork](https://github.com) — prediction markets and parlays on Solana. It is **not** a runnable application: there is no app source, lockfile, or build output here yet.

The full implementation lives alongside this folder as [`../bagwork`](../bagwork) (or your canonical clone of the product monorepo).

## Layout

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js trading app (shell only) |
| `apps/indexer` | Polymarket/Kalshi + CLOB + devnet RPC → Neon |
| `apps/rfq` | Keel maker bot |
| `apps/web/packages/engine` | Matcher, collateral, fees |
| `apps/web/packages/venues` | Venue adapters |
| `apps/web/packages/sdk` | Typed client |
| `programs` | Anchor programs (`bagwork-vault`, `bagwork-markets`, `bagwork-combo`) |
| `migrations` | Neon SQL migrations |
| `infra/goldsky` | Goldsky Turbo pipeline YAML |
| `docs` | Product docs and diagrams |
| `scripts` | Ops and `create-scaffold.ps1` |

See [SCAFFOLD.md](SCAFFOLD.md) for the directory tree, what to copy from `bagwork`, and what must stay out of git.

## Regenerate the tree

```powershell
.\scripts\create-scaffold.ps1
```

Safe to re-run; existing files are not overwritten.

## Run locally (after you copy code)

Once you have copied application source from `bagwork` (see SCAFFOLD.md):

```bash
npm install
cp .env.example .env
cp .env.example apps/web/.env
npm run dev
```

The web app listens on port **3847**. `next dev` reads **`apps/web/.env`**, not the repo-root `.env` only.

```bash
npm run index
npm run rfq
```

Scripts in root `package.json` match the product monorepo but will fail until real workspace packages and dependencies are added.