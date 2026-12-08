# Bagwork ↔ Totalis parity plan (Solana)

**Status:** Phase 0–3 wired in the app (2 Dec 2026). Ticket Buy/Sell is a 1-leg vault RFQ (Polymarket chart stays venue-only). Reown AppKit (or injected Phantom) signs faucet, Combo lock, and withdraw; `settle` uses the **user** vault PDA; indexer writes a real settle signature when the payer key is present; portfolio cash-out is live. Phase 4 (`bagwork_markets` CLOB) not started.  
**Sources:** Totalis Hyperliquid blog “What is Totalis?” (10 / 16 Nov 2026), Totalis Solana docs (`docs-main/solana` and `docs.totalis.trade`), live Bagwork as of 2 Dec 2026, **Privy docs** ([llms.txt](https://docs.privy.io/llms.txt) index, MCP at [docs.privy.io/mcp](https://docs.privy.io/mcp)).  
**Related:** [indexer.plan.md](indexer.plan.md) (display vs chain ingest), [parlay-workflow.md](parlay-workflow.md) (vault status machine), [backend-clone.plan.md](backend-clone.plan.md) (Solana clone notes).

This is the work order to make Bagwork a **working Solana product with the same two-layer shape as Totalis**, without the Neon matcher owning the screen, without fake cash, and without any Hyperliquid chain.

### Venue law — Polymarket, never Hyperliquid

Totalis’s public app runs on **Hyperliquid** (HIP-4 markets, HyperCore order book, HyperEVM vault). That blog is a **product-shape** reference only: singles vs Combos, RFQ, fees, exportable wallet.

**Bagwork does not use Hyperliquid at all.** No HIP-4, no HyperCore, no HyperEVM, no Hyperliquid RPC, no builder codes, no HYPE gas, no `hyperliquid` SDK, no HIP-4 deployer list. Do not index, trade, or settle against Hyperliquid.

| Totalis (Hyperliquid) — do not build | Bagwork — actually build |
| --- | --- |
| HIP-4 catalog | **Polymarket Gamma** catalog |
| HyperCore L2, history, tape | **Polymarket CLOB** (`/book`, `prices-history`, market WS) |
| Settlement reads HyperCore | Indexer reads **Polymarket** `outcomePrices` / resolved condition |
| USDC on HyperEVM / HyperCore | SPL USDC on **Solana** + `bagwork_vault` |

Kalshi may stay as an **optional extra catalog** already in `packages/venues`. It is not a Hyperliquid substitute and it is not required for parity. The HIP-4 replacement is **Polymarket**. If a change has to pick one venue, pick Polymarket.

---

## 1. What Totalis actually is (the blog, compressed)

Totalis is **not** a venue. It does not create HIP-4 markets and it does not run the singles order book.

| Layer | What it is | Who is the counterparty | Where funds sit |
| --- | --- | --- | --- |
| **Single** | One Yes/No, traded on Hyperliquid HyperCore | Another trader on the public book | Trader’s HyperCore USDC |
| **Combo** | 2–5 legs, RFQ, pays only if every leg wins | A market maker who quoted the whole Combo | Totalis vault on HyperEVM |

Rules that matter for a clone:

- Price on screen = the **public** book (everyone else sees the same number).
- Combo price = **whatever a maker will fill**, not the product of leg prices (legs can be correlated).
- Combo pays `payout × Π(leg results)`. Win = 1, loss = 0, 0.5 halves it.
- Combo fees: **1.5% of stake** on entry, **1% of profit above net stake** on a win. Singles: ~**0.1% builder** + Hyperliquid’s own fee.
- RFQ: 20s for new quotes, **2s** for the maker to confirm after accept, **30s** for a cash-out bid. No quote is guaranteed. Decline / timeout = nothing charged.
- Stake ≤ 1,000 USDC, payout ≤ 1,000× stake, net stake after fee ≥ 0.9 USDC.
- A market joins Combos only inside **7 days**, with a **live two-sided price**, from a listed deployer, **one leg per question**.
- Wallet is **embedded and exportable**. Vault moves only with the owner’s signature. Totalis pays gas. No token.
- Settlement is automatic from Hyperliquid’s own result. A losing leg closes the Combo without waiting for the rest. Cancelled market refunds stake **including** the entry fee.

That is the **Totalis** product on Hyperliquid. Bagwork copies the **split and the UX**, not the chain. Listed questions, prices, books, charts, and Combo settlement come from **Polymarket**, not HIP-4.

---

## 2. Solana mapping (the constraint that decides architecture)

Hyperliquid is Totalis’s venue. Bagwork’s venue is **Polymarket**. There is no HIP-4 on Solana, and we will not add a Hyperliquid client to fake one.

Two honest mappings. Pick one and keep it for the whole product.

### Mapping A — recommended (Solana cash + Polymarket display)

This is what the Totalis **Solana** docs already describe, with Polymarket as the public book (the role HyperCore plays for Totalis).

| Totalis on Hyperliquid (reference only) | Bagwork |
| --- | --- |
| HIP-4 catalog + HyperCore L2/history | **Polymarket** Gamma + CLOB. **Display only.** (Kalshi optional extra.) |
| Single = sign an order onto HyperCore | Single ticket is **view + 1-leg RFQ** (Solana docs allow 1–5 legs) **or** disabled until `bagwork_markets` has makers. Never a house AMM that moves the Polymarket chart. |
| Combo = RFQ + HyperEVM vault | Combo = RFQ + `bagwork_vault` on Solana. Maker locks worst-case USDC. Legs are Polymarket `condition_id` + side. |
| Settlement reads HyperCore | Indexer reads **Polymarket** `outcomePrices` and cranks `settle`. |
| Embedded wallet, exportable key | Privy Solana embedded wallet, exportable. Vault PDA `["vault", owner]`. |
| One cash number, three places | Wallet SPL USDC + vault free + vault locked. |

**Why this first:** Combos are the only thing Totalis has that Polymarket does not. The vault program is already on devnet. The Polymarket indexer is already in Neon. The loopholes (matcher writes the chart, fake $1,000, faucet to the deployer) are all in the **single** path.

### Mapping B — later (Bagwork CLOB, still settled from Polymarket)

`bagwork_markets` becomes a real complete-set CLOB. The wallet signs `place_order` / `match_orders`. The screen shows **two** books: **Polymarket** (indexer) and Bagwork (thin until makers). Settlement of that book is an operator oracle from **Polymarket**, same as Combo legs. Still no Hyperliquid.

Do **not** start Mapping B until Mapping A Combos lock, confirm, settle, and cash out with the **user’s** signature. A second empty book next to a fake Neon matcher is worse than no singles.

**Rejected mapping:** keep `placeOrder` as the live single, `UPDATE outcomes.price_tenths`, insert candles, `touchLadder` as the public L2. That is a house market pretending to be Polymarket’s CLOB. It is why bets “heavily move” price/odds/chart.

**Also rejected:** any Hyperliquid RPC, HIP-4 indexer, or “we’ll add Hyperliquid later.” Venue = Polymarket. Chain = Solana.

---

## 3. Gap table (blog vs Bagwork now)

### Product split

| Blog | Bagwork now | Gap |
| --- | --- | --- |
| Single trades a public book; Totalis is not counterparty | `placeOrder` in Neon vs `HOUSE_ID`; `execute()` then `renormalize` with impact `max(1, round(spent/2e6))` (~0.1pp per $2) | **House is the book.** Close it. |
| Screen price = public book | `outcomes.price_tenths` overwritten by fills; candles truncated `DELETE … OFFSET 48` | Display plane mixed with cash plane. |
| Order book is on-chain L2 | `touchLadder` paints a fake house ±1¢ ladder, optionally mixed with venue CLOB | Generic book. Venue `book_snapshots` already exist — use them alone. |
| Combo quoted by competing makers, held in vault | HTTP RFQ → 15s quotes → 5s confirm → `lock_parlay` **signed by `SOLANA_PAYER_KEY`**, taker vault = **payer**, not the user | Combo shape is right; **identity and signatures are wrong**. |
| Combo 2–5 legs | Engine `MIN_LEGS = 1`, `MAX_LEGS = 5` | Align UI: singles ≠ Combo. 1-leg RFQ is a single by another name (Mapping A) or rejected (blog). |
| Max payout 1,000× stake | `MAX_MULTIPLIER = 50` | Raise to 1,000 once makers and collateral can survive it. |
| 7-day Combo window, two-sided live price, one per question | Exclusion keys exist; 7-day + two-sided book gate is incomplete | Enforce in quote request, not in copy. |

### Money and auth

| Blog | Bagwork now | Gap |
| --- | --- | --- |
| Embedded wallet, exportable key, Totalis holds no key | `WalletProviders` returns `children`. Session is a **display-name cookie**. `createAccount` mints a random address and **$1,000 Neon cash**. | Not a wallet. Not Solana. |
| USDC in wallet / vault / HyperCore; vault moves only with owner signature | Faucet mints to **payer vault**. `lock_parlay` / `settle` always use payer + derived house/fee. User never signs. | Operator-custodial paper on a real program. |
| Deposit/withdraw free; first HyperCore activation is HL’s 1 USDC | Deposit credits Neon after minting to deployer | Show vault gross/locked/free from chain; withdraw = `withdraw` ix on user vault. |
| Combo 1.5% entry + 1% profit; singles ~0.1% builder | `TAKER_FEE_BPS = 100` (1%), `PROFIT_FEE_BPS = 100`. Singles size $1–$10,000 with no builder fee. | **Keep Solana docs (1% + 1%) as chain truth** unless we change the program. Do not silently adopt 1.5%. Optional later: fee config. |
| Quote 20s / confirm 2s / cash-out 30s | Quotes ~15s, request 90s, confirm 5s. No cash-out RFQ. | Match Solana docs first (15s / 5s). Then optionally retune timers to the blog without changing lock math. |
| Automatic settle ~10s after deciding leg | `settleOnChain` exists; indexer still records `chain_ops` as **paper**. Open sports legs have not produced a live settle signature. | Crank must write a real signature into `combo_positions`. |
| Cash out = maker that backs you bids in 30s | Missing | New RFQ to the filling maker only. |
| Scalar / fractional legs scale payout | Settle is win / lose / void only | Need `payout × Π(results)` or at least store `settled_payout_micro` (column already in 003). |
| Cancelled market refunds stake **and** entry fee | Void path exists on-chain; refund-fee behavior must match docs | Test it. |

### Catalog, fees, extras

| Blog | Bagwork now | Gap |
| --- | --- | --- |
| ~253 HIP-4 markets; ~70% Combo-eligible | Polymarket (and optional Kalshi) via indexer (~84 persisted). Not HIP-4. | **Correct.** Do not add Hyperliquid markets. Grow the Polymarket catalog. |
| Invite-only, 5 invites, referrals 40/10/3 | Visitor cookie `bagwork_rid`; no invite gate | Phase 5. Not a blocker for honest trading. |
| No token | None | Keep. |
| Totalis pays gas | User or payer pays depending on ix | Relayer later; first make the **user** the taker signer even if they pay rent. |
| Builders / MM API / status page | MM names are hardcoded `Keel` / `Northline` / `Sable` with vig 0.968 / 0.94 / 0.9 | Formula quotes, not competing software. Replace with a quote adapter interface. |

---

## 4. Product laws (close the loopholes)

These are invariants. A PR that violates one is not “temporary paper.”

1. **Display plane is Polymarket.** Charts, last, L2, tape, 24h change come from the Polymarket CLOB into Neon (`candles`, `book_snapshots`, `venue_trades`). Never Hyperliquid. `placeOrder` must not `UPDATE outcomes.price_tenths`, must not insert matcher candles, must not `DELETE` venue history.
2. **`touchLadder` is not the public book.** If we show a Bagwork book at all, it is resting orders on `bagwork_markets` or an explicit “Bagwork paper” badge. Default widget = venue L2.
3. **Cash is Solana.** The number in the header is `wallet USDC + vault.free` (and vault.locked as a second figure). No $1,000 gift on signup. Faucet (devnet only) mints to **that user’s** vault PDA.
4. **The taker signs.** `lock_parlay` accounts: user pubkey as owner, user vault PDA, maker vault PDA. Payer may still pay fees as fee-payer, but must not be the taker unless the user *is* the payer key.
5. **No fill, no fee.** RFQ with zero quotes or a declined confirm charges nothing.
6. **One question, one leg.** Exclusion keys + Yes/No of the same market rejected at request time.
7. **Indexer writes, request path reads.** Catalog/history/books are not fetched from Gamma/CLOB inside a page render. `npm run index` (or a worker) is required for live data.
8. **No txs to** `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme`. Branding stays Bagwork. No invented OI/movers.
9. **No Hyperliquid.** Catalog, books, charts, and settlement oracles are Polymarket. Do not add Hyperliquid endpoints, HIP-4 market ids, or HyperEVM vaults.

---

## 5. Work order (do in this sequence)

Do not skip ahead. Each phase has a stop test. If the stop test fails, the next phase will re-open the loophole.

### Phase 0 — freeze the lie (half day)

**Goal:** the screen stops lying even if trading is temporarily weaker.

Files:

- `apps/web/src/lib/db.ts` `placeOrder` — stop writing `outcomes.price_tenths`; stop matcher candle insert/truncate. Persist fills and cash only (or refuse singles — see below).
- `apps/web/packages/engine/src/engine.ts` — `execute` must not be the source of displayed chance. Keep `renormalize` for tests / future `bagwork_markets` matching only.
- `apps/web/src/components/trade/board.tsx`, `chart.tsx`, `ticket.tsx`, `market-live.tsx` — book and chart read `book_snapshots` / `candles` / live route only.
- `apps/web/packages/venues` `paintBooks` — venue L2 only; delete house-ladder merge on the public widget.

**Decision in this phase:** disable the Neon house matcher as the live Buy/Sell path. Ticket copy: “This price is the venue book. To trade it on Bagwork, add it as a Combo leg” (Mapping A) **or** grey the button with “Bagwork book not live.” Do not leave a silent house fill.

Stop test:

- Place a $100 paper bet (if any path remains) → Polymarket Yes % and the chart **do not move**.
- Order book levels match a CLOB/Kalshi snapshot in Neon, not a ±1¢ house ladder.
- `GET /api/v1/markets/{slug}/live` still updates from indexer, not from fills.

### Phase 1 — indexer off the request path (already started; finish)

**Goal:** kill lag that comes from sync-on-click.

- Keep `apps/indexer` as the only writer of catalog, candles, books, tape, `chain_events`.
- Next.js never calls Gamma/CLOB/Kalshi on the hot path after first paint (indexer.plan already says this; grep and delete remaining `loadVenues` from route handlers).
- Run indexer as a long process (`npm run index`), not `INDEX_ONCE` from a page.
- Batch catalog upserts (row-at-a-time ~5 min for 84 markets is the lag users feel).
- Live poll 2s is fine once Neon is warm; do not drop to venue HTTP from the browser.

Stop test: cold load of `/markets` and `/markets/[slug]` with indexer **down** still renders last Neon snapshot (stale badge OK). With indexer **up**, chart timestamps match venue history, not “48 fake minutes.”

Chain indexing is Substreams → `substreams.*` (devnet today). Do not block UI phases on the sink catching up.

### Phase 2 — honest balances + Privy (the wallet)

**Goal:** the account on screen is a **user-owned Solana pubkey** that owns a `bagwork_vault` PDA. Neither Bagwork nor Privy holds the key. This is Totalis’s “embedded wallet, export from Account, vault moves only with your signature.”

**Custody choice (do not mix):** [User wallets](https://docs.privy.io/wallets/overview/solutions/user-wallets.md) — non-custodial embedded wallets, plus optional Phantom/Backpack via connectors. **Not** organization wallets, treasury wallets, or server authorization keys that can move user USDC. Server signers are for Phase 5 gas sponsorship only, with policies that cannot withdraw.

**Docs while coding (mandatory):** do not implement Privy from training data. The SDK shape (Solana hooks live under `@privy-io/react-auth/solana`, Kit vs web3.js, identity tokens) changes. Before writing or when a type errors:

1. Fetch the index: [https://docs.privy.io/llms.txt](https://docs.privy.io/llms.txt)
2. Use the **Privy Docs MCP** at [https://docs.privy.io/mcp](https://docs.privy.io/mcp) — tools `search_privy_docs` and `query_docs_filesystem_privy_docs` (read `.mdx` paths). Add that MCP to Cursor/T3 so Phase 2 implementation hits live docs. Prefer MCP answers over this plan if they disagree.
3. Canonical pages for this phase:
   - Embedded wallets overview: [wallets/overview/embedded](https://docs.privy.io/wallets/overview/embedded.md)
   - React install / setup: [basics/react/installation](https://docs.privy.io/basics/react/installation.md), [basics/react/setup](https://docs.privy.io/basics/react/setup.md)
   - Solana Next.js: [recipes/solana/getting-started-with-privy-and-solana](https://docs.privy.io/recipes/solana/getting-started-with-privy-and-solana.md)
   - Devnet RPCs: [basics/react/advanced/configuring-solana-networks](https://docs.privy.io/basics/react/advanced/configuring-solana-networks.md)
   - External wallets (Phantom): [wallets/connectors/usage/connecting-external-wallets](https://docs.privy.io/wallets/connectors/usage/connecting-external-wallets.md)
   - SPL transfers (vault deposit path): [recipes/solana/send-spl-tokens](https://docs.privy.io/recipes/solana/send-spl-tokens.md)
   - Export key: [wallets/wallets/export](https://docs.privy.io/wallets/wallets/export.md) — Solana tab, `useExportWallet` from `@privy-io/react-auth/solana`
   - Identity tokens on the Next.js App Router: [user-management/users/identity-tokens](https://docs.privy.io/user-management/users/identity-tokens.md)
   - Node verify: [basics/nodeJS/installation](https://docs.privy.io/basics/nodeJS/installation.md) (`@privy-io/node`)
   - CSP: [security/implementation-guide/content-security-policy](https://docs.privy.io/security/implementation-guide/content-security-policy.md)

#### 2.1 Dashboard (once)

Create a Privy app (or reuse the existing App ID). Configure:

| Setting | Value |
| --- | --- |
| Chains | **Solana only** (no Ethereum embedded wallet) |
| Login | Email + Google (Totalis) + wallet (Phantom) |
| Embedded wallets | Solana, create on login for users without a wallet |
| Identity tokens | **On** — User management → Authentication → Advanced → “Return user data in an identity token” |
| Allowed domains | `localhost:3847`, `127.0.0.1:3847`, production host |
| Client | optional `NEXT_PUBLIC_PRIVY_CLIENT_ID` for web vs later mobile |

Put `NEXT_PUBLIC_PRIVY_APP_ID` in `apps/web/.env`. Put `PRIVY_APP_SECRET` **only** there (server). `.env.example` stays empty placeholders. Rotate any secret that was ever committed.

#### 2.2 Packages

In `apps/web` (Next 16.4 / React 19 — Privy requires React 18+ and TypeScript 5):

```bash
npm install @privy-io/react-auth@latest @privy-io/node@latest
npm install @solana/kit @solana-program/memo @solana-program/system @solana-program/token
```

Keep `@solana/web3.js@1.98.4` and `@solana/spl-token` for **`lib/chain.ts`** (Anchor-style ixs). Do **not** rewrite the vault client onto Kit in this phase. Privy’s Solana **UI** hooks want Kit for `config.solana.rpcs`; the SPL recipe still serializes a web3.js `Transaction` and passes bytes into `useSignAndSendTransaction`. Both are documented; use web3.js for Bagwork program ixs.

`next.config.ts` already uses **Turbopack**. Webpack `externals` for `@solana/kit` are **only** if we build with webpack — skip unless a webpack build fails. If Kit export errors appear, follow Privy’s Vite/webpack troubleshooting, not a random config.

`serverExternalPackages` already lists `@solana/web3.js`. Add `@privy-io/node` there if the Node SDK is imported from route handlers.

#### 2.3 Provider — replace the stub in `privy.tsx`

`layout.tsx` already wraps `<WalletProviders>`. When `NEXT_PUBLIC_PRIVY_APP_ID` is unset, keep returning `children` so the app still builds.

When set, mount (live docs, Solana Next.js recipe + setup):

```tsx
<PrivyProvider
  appId={process.env.NEXT_PUBLIC_PRIVY_APP_ID!}
  config={{
    appearance: {
      theme: "dark",
      accentColor: "#7c6bff",
      showWalletLoginFirst: false,
      walletChainType: "solana-only",
    },
    loginMethods: ["email", "google", "wallet"],
    solana: {
      rpcs: {
        "solana:devnet": {
          rpc: createSolanaRpc(process.env.NEXT_PUBLIC_SOLANA_RPC ?? "https://api.devnet.solana.com"),
          rpcSubscriptions: createSolanaRpcSubscriptions("wss://api.devnet.solana.com"),
        },
      },
    },
    externalWallets: {
      solana: { connectors: toSolanaWalletConnectors() },
    },
    embeddedWallets: {
      solana: { createOnLogin: "users-without-wallets" },
    },
  }}
>
```

Notes from docs:

- `config.solana.rpcs` is required **only** for Privy’s embedded `signTransaction` / `signAndSendTransaction` UIs. We will use those, so set **devnet** (not mainnet-beta).
- `toSolanaWalletConnectors()` is required to detect Phantom / Backpack. Deposit copy already mentions them.
- `createOnLogin: "users-without-wallets"` — one Solana embedded wallet, matching Totalis. Do **not** use `"all-users"` (extra wallets) unless we need HD accounts.
- Wait on `usePrivy().ready` (and `useWallets().ready`) before reading user/wallet state.

Login UX: `useLogin()` from `@privy-io/react-auth` on the existing sign-in control in `state.tsx` / shell. Do not keep the display-name cookie path once Privy is configured.

#### 2.4 Session — identity token, not a name

Today: `POST /api/session` → `openSession(displayName)` → `createAccount` inserts `randomAddress()` and **$1,000** `cash_micro`.

Replace with:

1. Client logs in via Privy. Privy sets `privy-id-token` (enable in Dashboard; prefer HttpOnly cookie + app base domain).
2. Client (or middleware) hits `POST /api/session` with no display-name body, or sends the identity token in `privy-id-token` header if cookies are blocked.
3. Route uses `@privy-io/node`:

   ```ts
   const privy = new PrivyClient({
     appId: process.env.NEXT_PUBLIC_PRIVY_APP_ID!,
     appSecret: process.env.PRIVY_APP_SECRET!,
   });
   const user = await privy.users().get({ id_token: idToken });
   ```

   **Do not** call `verifyAuthToken` on an identity token (docs: that method is access tokens only).
4. Read the Solana wallet from `user.linked_accounts` (`type === "wallet"`, `chain_type === "solana"`, prefer `wallet_client_type === "privy"`, else the connected Phantom).
5. Upsert `accounts` by **that address**. `cash_micro = 0`. Display name = email local-part or `user.id` slice, user-editable later. No `randomAddress`.
6. Keep `bagwork_session` as our own cookie **or** trust `privy-id-token` on every request. Prefer verifying the identity token on each authenticated API call so a stolen `bagwork_session` is not enough.

Phantom users: same upsert keyed by the connected Solana address. Vault PDA is still `["vault", owner]`.

#### 2.5 On-chain owner vs fee-payer

`chain.ts` today: `lockParlayOnChain` / `settleOnChain` / default `faucetOnChain` all use `loadPayer()`. Split:

| Role | Who | Signs |
| --- | --- | --- |
| **Owner** | Privy Solana pubkey | User, via `useSignAndSendTransaction` / `useSignTransaction` from `@privy-io/react-auth/solana` |
| **Fee payer** (optional) | `SOLANA_PAYER_KEY` | Operator, so the user needs no SOL on devnet |
| **Faucet mint** | faucet PDA | Operator pays the mint ix **to the user’s vault ATA**, never to the payer vault |

Flow for `open_vault` / `deposit` / `lock_parlay`:

1. Server builds a web3.js `Transaction` with the right accounts (owner = user pubkey, vault = PDA of user).
2. If sponsoring gas: `transaction.feePayer = payer.publicKey`, payer partial-signs, return serialized bytes to the client.
3. Client: `signAndSendTransaction({ transaction: serialized, wallet })` where `wallet` is the Privy (or Phantom) wallet from `useWallets()`.
4. Persist the signature on `chain_ops`.

Withdraw SPL from the wallet into the vault (or out to another address) follows [Sending SPL tokens](https://docs.privy.io/recipes/solana/send-spl-tokens.md): ATA for test USDC mint `7bEkF8uXGTsS6HHHymVqefvMNMcSuvcf4T6hgXUWQiFN`, user as `fromPubkey`.

Header balance = on-chain vault gross/free + wallet ATA. Stop treating Neon `cash_micro` as money; it can cache a last-known micro for the desk, refreshed from RPC/indexer.

#### 2.6 Export (Totalis Account → Private key)

Account page: `useExportWallet` from `@privy-io/react-auth/solana`. Only if `ready && authenticated` and a linked Solana Privy wallet exists. Solana export format is **Base58**. Copy: anyone with this key can move everything. **Never** call server `exportPrivateKey` / REST `/v1/wallets/{id}/export` for user wallets — that is for wallets the app owns, and it would put the key on our server.

Phantom users export from Phantom, not this button.

#### 2.7 CSP

`next.config.ts` currently sets `Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; object-src 'none'`. Privy login/export iframes need at least (from [CSP guide](https://docs.privy.io/security/implementation-guide/content-security-policy.md)):

- `frame-src` / `child-src`: `https://auth.privy.io`, WalletConnect verify hosts, `https://challenges.cloudflare.com`
- `connect-src`: `https://auth.privy.io`, `https://*.rpc.privy.systems`, WalletConnect relays, **`https://api.devnet.solana.com`** (and our `SOLANA_RPC_URL` if custom), Google OAuth if `loginMethods` includes google
- `script-src`: keep `'self'` plus Cloudflare Turnstile if captcha is on

Ship first as `Content-Security-Policy-Report-Only`, then enforce. Re-test CSP after every `@privy-io/react-auth` bump.

#### 2.8 What Phase 2 does **not** include

- Privy **gas sponsorship** / always-on fee payer product — Phase 5 ([wallets/gas-and-asset-management](https://docs.privy.io/wallets/gas-and-asset-management/overview)). Devnet can airdrop SOL to the embedded wallet or use the operator as fee-payer as in 2.5.
- Pregenerated wallets, MFA, 2-of-2 export quorums, policy engine, transaction webhooks — later.
- Rewriting `chain.ts` onto `@solana/kit`.

Stop test:

- Sign in with email → `usePrivy().ready` → a real Solana address in the shell (not a Base58-looking random string from `randomAddress`).
- Account → Export opens Privy’s modal; Bagwork never logs or stores the key.
- Faucet 10 test USDC → **that user’s** vault token account increases; a second account does not share the payer vault.
- Header is ~$0 on a fresh account (no $1,000).
- `lock_parlay` (even a dry-run Phase 3 stub) requires a Privy/Phantom signature whose `owner` account is the user’s pubkey.

`chain.ts` today is the bug: owner and fee-payer are both `loadPayer()`. Phase 2 splits them; Phase 3 uses the user signature on Combo lock.

### Phase 3 — Combo as the real product (this is Totalis)

**Goal:** 2–5 legs, competing quotes, user-signed lock, maker confirm, indexer settle, optional cash-out.

Keep **Solana fee math** unless we explicitly change the program:

```
taker_fee    = floor(stake * 100 / 10000)     # 1%
user_cost    = stake - taker_fee
total_payout = user_cost * quoted_odds
mm_risk      = total_payout - user_cost
profit_fee   = floor(winner_profit * 100 / 10000)
```

Timers: keep 15s quote / 5s confirm / 90s request (Solana docs) until MMs exist; then we can set 20s / 2s / 30s cash-out to match the blog without touching lock math.

Work:

1. **Quote adapter.** Replace hardcoded `MAKERS` vig with an interface: `quote(legs, stake) → { maker, payout, expires }`. First implementation can still be the three vig models **but** must refuse (no quote) when correlation / exclusion / empty book / stake too large — same as “makers can decline.” Empty RFQ is a valid outcome.
2. **Combo eligibility.** Event within 7 days (or unknown → out), both sides have a venue price, listed venue, one leg per `exclusion_key`, no Yes+No of same market. Surface “opens for Combos in …” on the ticket.
3. **Commit path.** Taker accepts → Neon holds request → maker confirm window → **one** `lock_parlay` tx: user signs as owner, house/maker vault already funded. If confirm misses: status expired, nothing on-chain, no fee.
4. **Settle crank.** Indexer: for each executed Combo, poll venue results. Deciding loss → `settle(lose)` immediately. All wins → `settle(win)` with stored payout. Void → `settle(void)` refunding stake **and** fee. Write `signature` on `chain_ops` (not `paper`). Claim winnings into taker vault (already in program).
5. **Fractional legs.** If a venue reports 0.5, either (a) treat as void until we extend `settle` or (b) pay `floor(payout * product)` off-chain then an ix that moves that amount. Prefer (b) using `settled_payout_micro` already in 003. Do not silently round 0.5 to a full win.
6. **Cash-out.** New request type to **the filling maker only**, 30s to bid. If taken: close Combo, profit fee on amount above net stake, remainder to taker vault. If no bid: stay open. No house obligation to bid.
7. **UI.** Combo screen: live quotes, countdown, “no quotes — drop a leg / lower stake.” Portfolio: Combo status `active | lost | won | cashed | cancelled` from chain_ops, not from cookie fills.

Stop test (devnet, two wallets: taker + maker):

- 2-leg Combo, quote, accept, confirm → `lock_parlay` explorer signature; taker vault locked; maker vault locked.
- Decline / timeout → no lock, no fee, can RFQ again.
- Indexer sees a losing Kalshi/Poly result → settle lose tx; taker locked returns 0 extra; maker unlocked.
- Forced void → stake + fee back.
- Header cash matches vault after each step.

### Phase 4 — singles on Solana (`bagwork_markets`)

Only after Phase 3 stop test.

- Initialize a market PDA per listed question (id = venue condition/ticker hash). 2 outcomes.
- User `open_trader`, `deposit` from vault or wallet.
- `place_order` / `match_orders` with user signature. Cap 16 orders is a program limit — say so in the ticket.
- Dual widget: **Venue book** (indexer) vs **Bagwork book** (account data). Never blend them.
- Oracle: when venue resolves, authority `resolve` on `bagwork_markets`; winners redeem. Same trust model as Combo settle (operator crank). Document it.
- Optional builder fee 0.1% on filled notional for Bagwork-book trades (blog singles fee), separate from Combo 1%.

Until makers quote this book it will be empty. That is correct. Do not refill it with `touchLadder`.

### Phase 5 — product completion (blog extras, not blockers)

- Invite codes + 5 invites; geo copy (Totalis excludes US persons — legal, not code, until you have counsel).
- Referrals 40% / 10% / 3% of **Combo** fees, weekly, min $5, unlock after $5 traded.
- SSE/WebSocket for RFQ (`rfq:{id}`) instead of 2s HTTP poll.
- Maker collateral netting (`bagwork_combo` worst-case) wired to live maker books, not only the landing page demo.
- Status page (API, indexer heartbeat, last settle).
- Relayer: Bagwork pays priority fees so users need no SOL (blog: “you don’t need to hold HYPE”).
- Mainnet: real USDC mint, Substreams package redeploy on mainnet ids, no faucet.

---

## 6. What already exists — do not rebuild

| Piece | Where | Reuse |
| --- | --- | --- |
| Trade UI (board, ticket, combo, portfolio, social) | `apps/web` | Keep Bagwork purple. No Totalis name. |
| Vault / markets / combo programs on **devnet** | ids in project-state skill | Do not rotate keypairs. |
| Test USDC + faucet PDA | `7bEkF8uXGTsS6HHHymVqefvMNMcSuvcf4T6hgXUWQiFN` | Faucet to **user** vault, not payer. |
| RFQ tables | `quote_requests`, `quotes`, `combo_positions`, `chain_ops` | Fix signers and status; don’t new schema unless cash-out needs a table. |
| Indexer + Neon 003 | `book_snapshots`, `venue_trades`, `candles`, `chain_events`, `pnl_daily`, `trader_stats` | Phase 1 finishes this. |
| Substreams `bagwork-chain` | Devnet sink | Redeploy network block when mainnet programs ship. |
| Fee helpers | `takerFee` / `profitFee` floor | Keep 1%+1% unless a later fee-config task. |
| Collateral worst-case | `bagwork_combo` + `src/lib/collateral.ts` | Use in Phase 3 maker lock amount. |

---

## 7. REA (use it, don’t wait on it)

REA cannot open Totalis program `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme` from RPC account data (no ELF). Do not treat `rea-main` as a Totalis dump.

Use REA **browser** tools against `https://app.totalis.trade/` when a capture session is available, for:

- Combo RFQ timing (quote TTL, confirm countdown, empty-quote UX).
- Cash-out sheet (who is asked, 30s, profit fee line).
- Account → export key copy and balance breakdown (wallet / vault / core).
- Single ticket: confirmation that the app does **not** move the chart on a tiny fill the way our matcher does.

Those captures refine Phase 3/5 UX. They must not change Mapping A (venue stays **Polymarket**, not Hyperliquid).

On our own programs, REA is optional: `bagwork_vault` / `bagwork_markets` source is in `programs/`. Prefer reading Rust over decompiling the deployed ELF.

---

## 8. File-level change list (when implementation starts)

| Phase | Primary files |
| --- | --- |
| 0 | `apps/web/src/lib/db.ts` (`placeOrder`), `packages/engine/src/engine.ts`, `components/trade/{board,chart,ticket,market-live}.tsx`, `packages/venues/src/index.ts` |
| 1 | `apps/indexer/src/{main,persist,clob}.ts`, market/list API routes — remove venue HTTP |
| 2 | `components/trade/privy.tsx` (PrivyProvider), `lib/session.ts` + `api/session` (identity token via `@privy-io/node`), `db.createAccount` (upsert by Solana address, cash 0), `lib/chain.ts` (owner vs fee-payer), `next.config.ts` CSP + `serverExternalPackages`, deposit/shell/export UI |
| 3 | `packages/engine/src/pricing.ts` (eligibility, multiplier cap), RFQ routes, `lib/chain.ts` lock with user sign, indexer settle crank, combo-screen, new cash-out route |
| 4 | `lib/chain.ts` markets ixs, ticket dual book, indexer resolve crank for `bagwork_markets` |
| 5 | referrals schema, SSE, status, relayer |

Tests: engine tests keep `renormalize`/`touchLadder` as **unit** tests of a matcher we no longer show; add RFQ eligibility tests; add chain client tests that the lock accounts are the **user** vault PDA.

---

## 9. Out of scope / will not do

- Deploy or call Totalis’s program. Clone behavior, not their accounts.
- **Anything Hyperliquid:** HIP-4, HyperCore, HyperEVM, HL RPC, builder codes, HYPE gas, Hyperliquid SDKs. Totalis-on-HL is a UX reference, not a backend.
- Do not use wallet-only Polymarket Polygon feeds for charts (CTF wallet activity, not CLOB). Use Polymarket CLOB / Gamma / PMXT instead.
- Invent 24h movers, OI, or HIP-4 markets.
- A Bagwork token.
- Mainnet USDC / paying relayer until Phase 3 works on devnet.

---

## 10. Definition of “as close as possible”

Bagwork is done with this plan when a new user can:

1. Open the app, see **Polymarket** odds/charts/books that do not jump because they clicked Buy. No Hyperliquid data on screen.
2. Sign in with email, receive a Solana wallet they can export, and read a cash number that is **on-chain**.
3. Faucet (devnet) or deposit test USDC into **their** vault.
4. Build a 2–5 leg Combo, get quotes or an honest empty state, take one, **sign**, see a lock signature, and later see automatic settle from the venue result.
5. Withdraw free USDC with their signature.

Singles on `bagwork_markets` (Phase 4) are our own Solana book, still marked against **Polymarket**. They are not HyperCore and they are not required for the product to work. Combos are.

Until Phase 0–3 pass, the app is a UI demo with a deployed vault used as an operator wallet. That is the current state. This plan is how it stops being that.
