# Bagwork-main scaffold

## Directory tree

```text
Bagwork-main/
├── README.md
├── SCAFFOLD.md
├── LICENSE
├── .gitignore
├── .env.example
├── package.json
├── Anchor.toml
├── Cargo.toml
├── apps/
│   ├── web/
│   │   ├── packages/
│   │   │   ├── engine/src/
│   │   │   ├── sdk/src/
│   │   │   └── venues/src/
│   │   ├── public/
│   │   ├── scripts/
│   │   ├── migrations/
│   │   └── src/
│   │       ├── app/(site)/
│   │       ├── app/(trade)/
│   │       ├── app/api/
│   │       ├── components/landing/
│   │       ├── components/trade/
│   │       └── lib/
│   ├── indexer/src/
│   └── rfq/src/
├── programs/
│   ├── bagwork-vault/src/
│   ├── bagwork-markets/src/
│   └── bagwork-combo/src/
├── migrations/
├── docs/diagrams/
├── infra/goldsky/
└── scripts/
    └── create-scaffold.ps1
```

Empty leaf directories contain a `.gitkeep` file so Git tracks the tree.

## What this repo includes

- **Config stubs** copied from `bagwork`: `.gitignore`, `.env.example`, root `package.json`, `Anchor.toml`, root `Cargo.toml` (workspace members only).
- **Workspace shells**: minimal `package.json` files (name, version, `private`) for `bagwork-web`, `bagwork-indexer`, `bagwork-rfq`, and `@bagwork/engine`, `@bagwork/sdk`, `@bagwork/venues` — no `dependencies`.

## What is intentionally omitted

- Application TypeScript, Rust, SQL, and Goldsky YAML **implementation**
- `node_modules`, `.next`, `target`, `.anchor`, `apps/web/.data`
- `.env` and any key material
- `.agents` / agent skill trees from the product repo
- Deep Next.js route folders (e.g. `api/combos/cashout/confirm`) — add routes when you copy `apps/web/src`
- `package-lock.json`, `Cargo.lock`, per-program `Cargo.toml`, and `lib.rs` sources

## What to copy from `bagwork` (suggested order)

1. `migrations/*.sql` → root `migrations/`
2. `apps/web/src/**` (app, components, lib, styles)
3. `apps/web/packages/*/src/**` and full `package.json` for each package
4. `programs/**` including each program’s `Cargo.toml` and `src/lib.rs`; copy root `Cargo.lock` when building on-chain code
5. `apps/indexer/**` and `apps/rfq/**` (source + full `package.json`)
6. `infra/goldsky/*.yaml`
7. `scripts/*` (migrations, devnet deploy, Goldsky secrets) except this scaffold script
8. `apps/web/public/**`, `apps/web/next.config.*`, `tsconfig*`, `postcss.config.*`, etc.
9. `docs/**` when you want product docs in this repo

After copying, run `npm install` from the repo root and add `apps/web/.env` from `.env.example`.

## Secrets and git

**Never commit:**

- `.env`, `apps/web/.env`
- `SOLANA_PAYER_KEY`, `KEEL_MAKER_KEY`, deploy keypairs, RPC API keys with billing
- Goldsky or Neon credentials (use Goldsky secrets / env locally)

`.env.example` is safe: placeholders only, public devnet program ids.

## npm scripts (root)

Root `package.json` scripts are copied from `bagwork` for parity. Until workspaces contain real code and dependencies, `npm run dev`, `index`, `rfq`, `test`, `smoke`, and `db:migrate` will not succeed.