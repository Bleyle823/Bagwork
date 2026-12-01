# Bagwork

Prediction markets and combos on Solana. The trading app is a paper book with the same rules as the Anchor programs in `programs/`: a complete-set order book, request-for-quote combos of two to five legs, and maker collateral that locks the worst case instead of the sum.

This deployment does not move real USDC. Sign in creates a paper wallet with $1,000 paper USDC.

## Run it

```bash
npm install
cp .env.example .env.local
# Put a Postgres connection string in DATABASE_URL.
npm run dev
```

The dev server listens on port 3847. The first request creates the schema and loads open markets from Polymarket and Kalshi, including their published team logos and prices. Trading stays in paper USDC.

```bash
npm test
npm run build
```

`DATABASE_URL` is required. Without it the markets pages report that the book is unavailable. A Neon project named `bagwork` is the database this app was designed against. Cursor hosting can also inject its own Postgres from `cursor-app.json` and `migrations/001_init.sql`; the app seeds an empty database on startup.

## Where to click

- `/` landing
- `/markets` the board: sports, futures, live game, leaderboard
- `/crypto`, `/esports`, `/sports`, `/economics`, `/finance`
- a market page: buy, sell, market or limit, build a combo
- `/combo` the slip, maker quotes, place
- `/portfolio` shares, resting orders, cash out
- `/social` the weekly board and the tape

## Layout

| Path | What it is |
| --- | --- |
| `src/app` | Landing and the trading app |
| `src/lib/engine.ts` | Complete-set matching |
| `src/lib/collateral.ts` | Worst-case combo lock |
| `src/lib/pricing.ts` | Maker quotes and the 1% taker fee |
| `programs/bagwork-markets` | On-chain book |
| `programs/bagwork-combo` | On-chain vault |
| `PLAN.md` | How the public Totalis design maps onto this repo |

Build the programs with Anchor 0.31 when the Solana toolchain is installed:

```bash
anchor build
```

The combo crate also has plain unit tests for the collateral rule:

```bash
cargo test --manifest-path programs/bagwork-combo/Cargo.toml --lib
```
