---
name: Bagwork Totalis rebuild
overview: Turn bagwork into a Totalis-shaped trading app. Singles use Polymarket the way Totalis uses Hyperliquid. Parlays and settlement follow the Totalis Solana workflow recovered by REA. Charts match the Totalis graphs. Architecture is drawn in Excalidraw. The project docs are written with the Mintlify MCP. Devnet vaults settle in test USDC.
todos:
  - id: monorepo
    content: Reshape bagwork into apps/web, apps/indexer, apps/rfq, packages/engine, packages/venues, packages/sdk, programs, infra/goldsky, docs
    status: completed
  - id: excalidraw
    content: Connect the Excalidraw MCP and draw the architecture scenes, then place those images in the Mintlify docs and the short READMEs
    status: completed
  - id: mintlify-docs
    content: Write the Bagwork docs with the Mintlify MCP on a Bagwork deployment, and do not edit the Totalis docs
    status: cancelled
  - id: rea-parlay
    content: REA the public Totalis Solana program and app flow, draw that workflow in Excalidraw, write it up, then implement it in the bagwork programs
    status: completed
  - id: contracts
    content: After the REA workflow is written down, implement vault, parlay, and settlement on devnet with a test USDC mint and record the program ids
    status: completed
  - id: indexer
    content: Move Polymarket and Kalshi reads into the indexer; serve the board and SSE touches from Postgres; feed Totalis-style charts from price history
    status: completed
  - id: privy
    content: Replace the paper session with Privy Solana embedded wallets and a one-time enable-trading signature
    status: completed
  - id: paper-ui
    content: Click through profile, portfolio, deposit, feed, leaderboard, P&L cards, and social on Totalis, rebuild each in Paper with REA notes, then match them in apps/web
    status: completed
  - id: rfq
    content: Wire combo quotes, exclusion keys, 1% fees, and vault lock/settle to the devnet programs
    status: completed
  - id: verify
    content: Browser-check profile, portfolio, deposit, feed, leaderboard, P&L cards, and social on port 3847 against the live Totalis screens, then the combo slip and ticket
    status: completed
isProject: false
---

# Bagwork as a Totalis-shaped Solana app

## What is already true

[PLAN.md](C:\Users\Omen\Desktop\bagwork\PLAN.md) and the current app already sketch this product: a dark trading shell, a Postgres book in [src/lib/engine.ts](C:\Users\Omen\Desktop\bagwork\src\lib\engine.ts), and two Anchor programs (`bagwork_markets` `FTcRz2h8ksWjWAuCZZR1tcYD57FAa62dL5QXs3MnxL9Q`, `bagwork_combo` `2rMfsDQZWvqBM3vM1kyFN2DvKNhkQbcd5xH6BPUw1hoN`) aimed at localnet. Sign-in is a paper wallet. [src/lib/venues.ts](C:\Users\Omen\Desktop\bagwork\src\lib\venues.ts) already maps Polymarket Gamma and Kalshi public markets into that book, but it fetches them inside the web process.

Two products share one chrome, matching how Totalis is actually split:

- **Singles replace Hyperliquid.** Where Totalis trades a HIP-4 outcome on HyperCore (yes/no ticket, book, cents price, buy/sell, “build a combo”), Bagwork trades the same screen against **Polymarket**. The leg id is the Polymarket `condition_id` plus side. Prices, touch, and history come from Polymarket’s public client and the orderbook subgraph. The user’s cash and shares still settle in Bagwork’s Solana book with devnet test USDC. Kalshi stays a second public catalog for legs, not the single-outcome exchange.
- **Parlays stay the Totalis Solana product.** Quote request, maker competition, commit, atomic lock of stake and maker collateral, then win / lose / void settlement. Docs give the rules (1–5 legs, no shared `exclusion_keys`, 1% taker fee on stake, odds on net stake, 1% profit fee, void returns both sides). The on-chain shape comes from REA, below. Their program `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme` is studied and not called.

The screenshots are the consumer chrome (nav, combo slip, ticket, book, deposit, graphs). Deposit copy that says “USDC on Hyperliquid” becomes **devnet test USDC into a Bagwork vault**. The word Totalis stays off the product.

## What we will not fork

Polymarket’s exchange is Polygon Solidity. `ctf-exchange` is archived MIT; `ctf-exchange-v2` is a non-MIT license. Neither deploys on Solana. Kalshi’s public org is starters and unrelated forks (`kalshi-starter-code-python`, `tools-and-analysis`); the exchange is not open source.

Use, do not copy:

- Polymarket public reads via `@polymarket/client` (`Polymarket/ts-sdk`, MIT) and the subgraphs already in [polymarket-subgraph-main](C:\Users\Omen\Desktop\polymarket-subgraph-main) (`orderbook-subgraph`, `polymarket-subgraph`) through The Graph.
- Kalshi **public** market REST only (`https://external-api.kalshi.com` or demo). No Kalshi trading keys, no orders on Kalshi.
- Totalis docs as the rulebook, plus the REA workflow note below. No Totalis API keys and no calls that move a Totalis vault.

Polymarket MCP is currently unauthenticated. If auth fails during the build, Gamma plus the subgraph is enough for singles.

## Layout that can be split into a GitHub org later

Keep one repo. Each top-level directory is a future org repo (copy the folder, give it its own `package.json` or `Cargo.toml`):

- `apps/web` — current Next.js app, moved out of the repo root
- `apps/indexer` — Polymarket/Kalshi poller and Goldsky consumer
- `apps/rfq` — in-process quote makers (the three paper makers become a small service)
- `packages/engine` — matcher, collateral, fees (today’s `src/lib/engine.ts` and `collateral.ts`)
- `packages/venues` — Polymarket and Kalshi adapters plus `exclusion_keys`
- `packages/sdk` — typed client the web app uses for book, vault, and RFQ
- `programs/` — `bagwork-markets`, `bagwork-combo`, new `bagwork-vault`, shared `bagwork-usdc` mint config
- `infra/goldsky` — pipeline config for our program logs
- `docs/` — Mintlify source (`docs.json` and MDX) when the deployment is git-backed, plus `docs/diagrams/` for the Excalidraw PNGs. The pages themselves are written through the Mintlify MCP.

Root keeps `Anchor.toml`, workspace `Cargo.toml`, and a pnpm or npm workspace so `apps/web` still runs on port 3847.

```mermaid
flowchart LR
  web[apps/web]
  privy[Privy embedded wallet]
  venues[Polymarket and Kalshi public data]
  graph[Polymarket subgraph]
  idx[apps/indexer]
  db[(Postgres)]
  rfq[apps/rfq]
  vault[bagwork_vault]
  book[bagwork_markets]
  combo[bagwork_combo]
  web --> privy
  web --> db
  idx --> venues
  idx --> graph
  idx --> db
  web --> rfq
  web --> vault
  web --> book
  web --> combo
  idx --> vault
```

## Excalidraw for every explanation

Connect [Excalidraw+ MCP](https://plus.excalidraw.com/docs/mcp) at `https://api.excalidraw.com/api/v1/mcp?toolsets=drawing` before the first diagram. Cursor needs a bearer API key for that host (OAuth is not available in Cursor). If the key is missing, stop at that step and ask for it. Do not invent one. Drawing tools only: no workspace admin, no invites.

These scenes are the pictures in the repo. The live trading graphs stay the Totalis charts. Excalidraw does not replace them.

Draw with `create_diagram` or `create_mermaid_diagram`, then `check_scene_layout` and `take_screenshot`. Fix overlaps before exporting. `share_scene` with view access, and save a PNG under `docs/diagrams/` so GitHub renders it without an Excalidraw login. `docs/diagrams/README.md` lists each scene name and its share URL.

One scene per idea. The Mintlify page is the write-up. The README in that package stays short and links to the page, with the same PNG so GitHub still shows the picture:

- Product split (Polymarket singles, Kalshi catalog, Solana parlays) on the docs home, linked from the root [README.md](C:\Users\Omen\Desktop\bagwork\README.md).
- Parlay status machine on the parlays page, drawn from the REA note, not from a guess made before REA.
- Vault balances and the atomic lock on the vault page, linked from `programs/README.md`.
- Indexer path (Polymarket, Kalshi, subgraph, Postgres, SSE) on the indexer page, linked from `apps/indexer/README.md`.
- Route map of the trading shell on the app page, linked from `apps/web/README.md`.
- Devnet deploy (test USDC, the three programs, Privy wallet) on the devnet page.

When a later change alters a flow, replace that diagram in place, commit the new PNG, and update the Mintlify page in the same pass. A page that describes a flow shows the picture next to the prose.

## Mintlify writes the docs

The long-form docs are a Mintlify site, written with the Mintlify MCP. [docs-main](C:\Users\Omen\Desktop\docs-main) is the Totalis site. Do not edit it, and do not pick a deployment whose name is Totalis.

Start with `list_deployments`. Use a deployment named for Bagwork. If none is connected, stop and ask which subdomain to use before writing pages. Do not create pages on a guessed subdomain.

Before the first page, call `read_skill` and read the index, then only the reference files the pages need (pages, navigation, `docs.json`). Pass `subdomain` on every call. Nothing is remembered between calls.

Pages, in nav order:

- Home: what Bagwork is, the Polymarket singles versus Solana parlays split, the Excalidraw product picture.
- Singles: Polymarket `condition_id` and side, the book, and devnet settlement.
- Parlays: the REA workflow, exclusion keys, fees, and the status diagram.
- Vault: gross, locked, free, and the atomic lock.
- Devnet: program ids, the test USDC mint, the faucet, and the env vars.
- Sign-in: Privy and the one-time enable-trading signature.
- Indexer: venues, the subgraph, Goldsky, and SSE.

Write with `edit_page` for changes and `write_page` for a new page. Upload each Excalidraw PNG with `upload_file` and place it on the page. Set the nav with `update_config`. On a site, edits stay unpublished until `publish`; after that, wait until `deployment_status` reports `live`. A workspace commits on its own and has no publish step. If the deploy branch requires a pull request, use `create_branch` and say so.

The in-app docs route links to this site. It does not keep a second copy of the same pages. Package READMEs stay a few paragraphs plus the diagram and the link.

One widget is enough if the fee math is clearer as something the reader can change: stake and odds in, net stake and payout out, using the 1% taker fee and the 1% profit fee. Read `reference/widgets.md` before writing it. No other widgets.

## REA of the Solana parlay, before contracts are frozen

Execution starts with REA on public artifacts only, using the REA tools and [rea-main](C:\Users\Omen\Desktop\rea-main). The job is to write down **their** parlay and settlement workflow, then implement that workflow in Bagwork. It is not a byte-copy of their program and it does not send transactions to it.

Recover, in this order:

1. **Public app.** On `https://app.totalis.trade/`, trace a parlay from leg pick to quote stream, commit, vault lock, and the settled position. Record the requests, status names, and which Solana instructions the wallet is asked to sign.
2. **Published program.** Inspect `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme` and any other program the app loads beside it: instruction names, account layout, vault balances (gross / locked / free), position account, fee account, and the three settlement paths (every leg wins, any leg loses, a leg voids).
3. **Docs check.** Diff that recovered flow against Totalis Solana docs (lifecycle, vault architecture, limits and fees). Where the chain and the docs disagree, the chain wins, and the note says so.
4. **Write the parlays page in Mintlify** with the status machine, the instruction sequence, and the account list Bagwork will mirror. Draw that machine in Excalidraw and put the PNG on the same page. A local `docs/parlay-workflow.md` is only the git copy of that page when the deployment is git-backed.

Then implement that note:

- `bagwork_vault`: one vault per trader, the same three balances, deposit and withdraw of one SPL mint.
- `bagwork_combo`: quote commit locks taker stake and maker collateral in **one** transaction; settlement pays the winner minus the profit fee frozen on the position at open; void releases both sides including the taker fee.
- `bagwork_markets`: Polymarket-backed singles. A crossing order updates both traders in one instruction (the crank PLAN.md already calls for). A single’s outcome id is the Polymarket condition and side, which is also what a parlay leg points at.
- Resolution crank: the indexer proposes a winner from Polymarket or Kalshi resolution; an authority instruction sets it. The rules tab says this is an operator crank, not a trustless bridge.

Deploy to **Solana devnet** with `~/.config/solana/id.json` (create it if missing, airdrop devnet SOL). Create a **Bagwork test USDC mint** (6 decimals) and a faucet that mints a capped amount to the connected Privy wallet. Point `Anchor.toml` `[programs.devnet]` at the deployed ids and write them into `apps/web` env. Cluster is devnet only. No mainnet. No key extraction, no use of their enclave, no auth bypass.

## Graphs, matched to the Totalis screens

The charts are part of the 1:1, not a generic sparkline. Paper gets a frame for each, and `apps/web` implements one chart component with those variants. Series colors, end labels, grid, and the carousel come from the live app and the attached shots.

- **Outcome history** (hero, game page, and the small chart above the book): step lines, one series per outcome, line color matching that outcome. A filled dot and a percent pill sit on the right end of each line. Dotted horizontal grid, a right-hand percent rail (40 / 20 in the shot), date labels under the plot (Nov 30, Dec 1), and the chevron plus dot carousel when a game has more than one range. Tottenham / Draw / Fulham on the ticket is the same component, compressed.
- **Portfolio P&L** (the right card): hairline area in green, range tabs `1D` `1W` `1M` `ALL` with `1M` selected by default in the empty shot, “Past month” under the figure.
- **Social position** (the popover): teal step line, a numbered avatar marker on a fill, time axis (3:00 AM, 9:00 AM, 3:00 PM), percent rail at 0 / 25 / 50 / 75, a `1D` menu, and the trade-count row under the plot.

Data, not a drawing of the screenshot: outcome series from Polymarket price history (subgraph, falling back to the indexer samples). Portfolio and social series from our own fills and vault P&L. Empty books still render the axes and a flat line at the current price so the frame matches before anyone has traded.

## Speed

Today the first request pulls venues inline with an 8 second timeout. That moves to `apps/indexer`:

- Hot path: Postgres already holds the board; the web app reads it and subscribes to a short SSE of touch updates.
- Outcome charts read Polymarket price history through the subgraph. Portfolio and social charts read our fills. Both go through the chart component above, not a one-off polyline.
- Our fills, vault locks, and P&L: a Goldsky Solana pipeline into the same Postgres, with the indexer as the fallback poller if Goldsky credentials are absent.
- Market grid: windowed list, stable row heights, logos from the venue CDN with the existing `safeLogo` allowlist.
- The same REA pass records how the public app keeps the board fast (what it caches, what it streams, what it does not refetch on each navigation). Those findings land in the indexer and the shell.

## Sign-in

Replace the paper session in [src/components/trade/state.tsx](C:\Users\Omen\Desktop\bagwork\src\components\trade\state.tsx) with Privy (`@privy-io/react-auth`) Solana embedded wallets, using the Privy docs MCP for the current Solana setup. `NEXT_PUBLIC_PRIVY_APP_ID` and `PRIVY_APP_SECRET` come from the environment. If they are missing, the app still builds and the deposit button explains that Privy is not configured. A one-time “enable trading” signature lets the web server submit devnet instructions for that wallet’s vault. The user can still disconnect. Privy stays the wallet. The parlay program beside it is ours, shaped by the REA workflow note, not their enclave and not a call into their deployed program.

## beUI, only where it matches the frame

[starc007/ui-components](https://github.com/starc007/ui-components) (beUI, MIT) is copy-paste React, Tailwind v4, and Motion, installed with `npx shadcn@latest add @beui/<slug>` into `apps/web`. Do not clone the library repo, and do not pull casino, agent chat, React Native, or Pro blocks.

Use a component only when its structure is already the Totalis control and the skin can be the Bagwork tokens (dark ground, orange primary, quiet type). Restyle the installed source. If the motion changes placement or the control would not pass a side-by-side with the screenshot, skip it and keep the plain markup.

Fits:

- `tabs` underline for Positions / Orders / History / Rewards, Open / Closed, and Buy / Sell.
- `select` or `dropdown-menu` for the market-board filters and the chart range menu.
- `input` for the search field.
- `button-base` for Deposit, Withdraw, and Buy Yes, and `button-stateful` when that button is waiting on a signature or a quote.
- `tooltip` on book prices and disabled combo legs.
- `animated-toast-stack` for fill, deposit, and quote confirmations.
- `table` only if a dense list (orders, history) needs windowing. The All Markets grid stays cards.
- `order-book` for the green/red ladder on the game ticket, skinned to the Tottenham book.
- `line-chart` and `sparkline` as the base for the three graphs only if they can draw step series, the end percent pill, the dotted grid, and the right-hand rail. If they cannot, the chart stays custom and beUI is not wrapped around it.

Skip metallic, magnetic, and expanding-arrow buttons. The orange Deposit pill is a flat button.

## Profile, portfolio, deposit, feed, leaderboard, P&L, and social

These seven are matched on their own, before the rest of the chrome is treated as done. Bagwork’s current portfolio is a three-stat page and its social page is a weekly list plus a tape. Both are replaced. The live app at `https://app.totalis.trade/` is the reference. For each surface, in this order, and only then the code:

1. Click through it on the live site. Capture the empty state and a populated state, and every tab that surface has.
2. REA the public page for that route. Record the DOM regions, the request that fills the card, and the series shape for any chart. Public frontend only. No auth bypass.
3. One Paper artboard per surface, plus a second artboard where the empty and populated states differ. Desktop width 1440. Compare a Paper screenshot to the live shot and fix placement before leaving the frame.
4. Implement from the Paper JSX and computed styles. Browser-check that surface on port 3847 against the live site before starting the next one.

What “matched” means for each:

- **Portfolio.** Two cards on one row. Left card: “Portfolio”, the large cash figure, Cash and Positions underneath, an orange Deposit pill and a gray Withdraw pill. Right card: Profit/Loss, the range tabs `1D` `1W` `1M` `ALL`, the large figure, the period caption, and the green hairline chart. Under the cards: Positions, Orders, History, Rewards with the active tab underlined, and Open / Closed on the right. Empty positions sit in the middle of the page: the orange mark, “No open positions”, the one-line explanation, and “Browse markets”. The dotted footer sits at the bottom.
- **Deposit.** The modal over the portfolio, not a separate page. Title, close control, Crypto and Card or bank tabs. The Crypto tab keeps Totalis’s row layout (icon, title, subtitle, address pill with copy, fee line, then the chain, wallet, and exchange rows with chevrons). The copy says Solana devnet test USDC, not Hyperliquid. Card or bank is present and styled the same way, and it does not charge a card. It points at the devnet faucet.
- **P&L cards and charts.** The portfolio Profit/Loss card, the green and red figures on feed rows, and the position popover (large figure, “held as it settled”, the teal step line, trade markers, time axis, percent rail, range menu). Same chart component as the graphs section, skinned per surface. A flat line still draws the axes when there are no fills.
- **Social and feed.** The Social destination is a feed of people, not a two-column leaderboard. Each row is avatar, name, what they did, when, the market, the outcome marks, and the P&L flush right. Clicking a row opens the position popover. Click every tab the live Social page has and match those too.
- **Profile.** Click the avatar and the name on a feed row and follow whichever surface opens, popover or page. Match the header (avatar, name, Follow, close), the position summary, and the P&L chart. Follow changes state on click and does not navigate away.
- **Leaderboard.** The Weekly Leaderboard card on the home hero (trophy, prize pool, time left, chevron) and the surface that opens when that card is clicked. Rank, name, and P&L line up in columns. The prize figure and the countdown use the same type and placement as the live card.

Combo, the game ticket, the book, and the All Markets grid stay in the same Paper pass, after these seven. They are not a substitute for them.

## Design, then code

Paper is connected (Bleyle’s Team). The seven surfaces above are first. Then walk the remaining attached screens: combo with the slip, Premier League filter, outcome chart, game ticket and book, All Markets grid, featured hero.

Rebuild every frame at 1440. Match placement, type, radii, the orange primary, the purple combo chip, and the green/red book. Export JSX and computed styles, then implement in `apps/web` under the Bagwork wordmark. Install a beUI component only after that frame shows the control it is replacing.

The browser check on port 3847 walks profile, portfolio (empty and with a position), deposit (both tabs), feed, leaderboard, each P&L card, and social, then the combo slip and the market ticket.

## Subagents

The parent agent keeps the plan, the gates, and the merge. It does not hand the whole build to one subagent. Each subagent is a `generalPurpose` Task with a self-contained prompt (the subagent does not see this chat), the directories it may write, and the report it must return: files changed, commands run, and anything it refused to guess. Launch independent tasks in one message. Local only. No cloud agents.

Do not overlap writes. Two agents never edit the same file. Paper is one canvas, so only one agent draws at a time. The browser click-through is one agent, because it is one site.

**Wave A, read only, in parallel.**

- Parlay agent. REA the public app flow and program `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme`. Return the status machine, instruction sequence, and account list. It does not edit programs.
- Surfaces agent. Click profile, portfolio, deposit, feed, leaderboard, P&L, and social on `https://app.totalis.trade/`, empty and filled. REA each public view. Return a note per surface: regions, requests, chart series, and screenshot paths.
- Venues agent. Confirm the Polymarket public client and the subgraph entities for price history, and the Kalshi public market fields. Return the adapter shapes. No orders on either venue.
- Docs agent. `list_deployments` and `read_skill` for Mintlify. Return the Bagwork subdomain, or say that none is connected. Do not write pages, and do not open the Totalis deployment.

The parent writes `docs/parlay-workflow.md` from the parlay report before Wave B starts. Contracts do not start on a guessed workflow.

**Wave B, disjoint directories, in parallel, after the workflow note exists.**

- Programs agent. `programs/` only. Implement the recovered vault, parlay, and match crank. Deploy to devnet. Return the program ids and the test USDC mint.
- Indexer agent. `apps/indexer` and `packages/venues` only. Polymarket and Kalshi reads, Postgres, SSE. It consumes the venues report.
- Diagrams agent. Excalidraw only. One scene per flow in the Excalidraw section. Return PNG paths and share URLs. It draws the parlay scene from the workflow note, not from memory.
- Chart spike. One `best-of-n-runner` in its own worktree, and only for the chart component: beUI `line-chart` skinned to the Totalis step line, versus a small custom chart. The parent keeps the one that can draw the end pill, the dotted grid, and the percent rail, and discards the other branch.

**Wave C, after the programs ids and the surface notes exist.**

- One Paper agent, surfaces in order: portfolio, deposit, P&L cards, social feed, profile, leaderboard, then combo, ticket, book, and the market grid. It returns JSX and computed styles per frame.
- As each frame is accepted, a web agent implements only that surface under `apps/web`. The next frame can be drawn while the previous one is being coded, as long as they do not touch the same components.
- Privy and the deposit action wait until the programs agent has returned the vault id and the mint. The deposit layout does not wait. It can be built against a stub and wired when the ids land.
- Mintlify agent. Writes the pages in the Mintlify section, uploads the diagram PNGs, and publishes. It starts once the diagrams agent has the images and the programs agent has the ids. It does not edit Totalis.

The parent runs the engine tests, the devnet smoke check, and the browser pass. A subagent report that lacks file paths or program ids is redone before the next wave uses it.

## Order of work

The steps below are the dependency order. The Subagents section says which of them run together. A wave does not start until the gate in front of it is written down.

1. Wave A in parallel: Excalidraw auth, Mintlify deployment check, REA of program `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme`, the seven-surface click-through, and the venue adapter notes. Write the parlays page from the REA report before any program change is treated as final.
2. Monorepo move on the parent, without behavior change. Tests in `packages/engine` still pass. This finishes before Wave B, so the new directories exist.
3. Wave B in parallel: programs and the devnet deploy, the indexer and venue adapters, the Excalidraw scenes, and the chart spike. The web app reads Postgres and SSE only.
4. Wave C: Paper frames for the seven surfaces, then the web agent implements each accepted frame. Privy and the vault deposit wire up once the program ids exist. The deposit layout can start earlier against a stub.
5. Parlay RFQ in the web agent against the vault, using the recovered status machine, exclusion keys, and fee math. Paper and code for the combo slip, ticket, book, and market grid stay in Wave C.
6. The Mintlify agent publishes once the diagram PNGs and the program ids are in. Goldsky config for program logs lands with the indexer agent.
7. The parent browser-checks profile, portfolio, deposit, feed, leaderboard, P&L, and social against the live site, then the combo slip and the market ticket. Confirm Mintlify `deployment_status` is `live`.
