# Bagwork

Prediction markets and parlays on Solana. Singles use Polymarket the way Totalis uses Hyperliquid: the yes/no ticket, the book, and the price history come from Polymarket. Parlays follow the Totalis Solana workflow in [docs/parlay-workflow.md](docs/parlay-workflow.md). Kalshi is a second public catalog. Settlement is the Bagwork programs on Solana devnet, in test USDC.

![Product split](docs/diagrams/product-split.svg)

## Run it

```bash
npm install
cp .env.example .env.local
npm run dev
```

The app listens on port 3847. Leave `DATABASE_URL` empty and the book is stored in `apps/web/.data`. Set `DATABASE_URL` to use Postgres. The first request creates the schema and loads open markets from Polymarket and Kalshi.

```bash
npm test
npm run index
npm run rfq
```

Set `NEXT_PUBLIC_PRIVY_APP_ID` to turn on the embedded Solana wallet. Without it, sign-in is a devnet session and the deposit dialog says Privy is not configured.

## Where to click

- `/markets` the board, including the weekly leaderboard card
- `/portfolio` cash, positions, profit and loss, deposit
- `/social` the feed, a profile popover, and the leaderboard
- `/combo` the slip
- a market page for the ticket and the book

## Layout

Each directory can be copied into its own repository later.

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js trading app |
| `apps/indexer` | Polymarket and Kalshi poller |
| `apps/rfq` | Quote service |
| `apps/web/packages/engine` | Matcher, collateral, fees |
| `apps/web/packages/venues` | Venue adapters |
| `apps/web/packages/sdk` | Typed client |
| `programs` | Anchor programs, including `bagwork-vault` |
| `infra/goldsky` | Pipeline config for program logs |
| `docs` | Parlay workflow and diagrams |

Program ids and the devnet faucet are in `.env.example`. `scripts/deploy-devnet.ps1` deploys once the Solana and Anchor CLIs are installed. The vault id in that file is a placeholder until its keypair exists. The longer write-up belongs on the Bagwork Mintlify site. These pages are the git copy.
