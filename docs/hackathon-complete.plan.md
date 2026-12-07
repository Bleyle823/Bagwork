# Hackathon-complete plan (Solana devnet E2E)

**Deadline:** Tuesday 8 Dec 2026, 4:00pm ET.  
**Cluster:** Solana **devnet**. Same programs and instructions as mainnet; only `cluster` + USDC mint change.  
**Do not this week:** mainnet deploy, `bagwork_markets` CLOB, posting to Polymarket, audit, referrals, invite wall, PREDICT pm-AMM.

Judges score a **working Solana loop** they can run without you at the keyboard, and “could people actually use this?” A cookie paper fill with Keel names is not a Solana product.

## Target loop (must work cold)

1. Privy or Phantom on **devnet**
2. Faucet/deposit **test USDC into their vault PDA** `["vault", owner]`
3. 2–5 leg Combo from **live Polymarket** odds (Kalshi optional extra)
4. A **maker process** quotes (and can decline)
5. User **signs** `lock_parlay` → explorer link
6. Indexer **settles** from Polymarket (or cash-out void) → second explorer link
7. Withdraw free USDC with their signature → explorer link

Header cash = `readVault`. Collateral = **Keel’s vault**, not `HOUSE_ID` paper.

## Score vs now → after this plan

| Slice | Weight | Start | After this week |
|---|---|---|---|
| UI + Polymarket display | 15 | ~13 | 14 |
| Programs on devnet | 15 | ~14 | 14 |
| User-signed vault lock | 20 | ~8 | 18 |
| Deposit / withdraw on user PDA | 10 | ~5 | 9 |
| Maker **bot** (not formula names) | 20 | ~2 | 16 |
| On-chain settle / cash-out | 10 | ~4 | 9 |
| Demo RPC + video + “what’s new” | 10 | ~2 | 8 |
| **Total** | **100** | **~45** | **~88–92** (100 needs video + Helius + live rehearsal) |

Production mainnet stays ~35%. Ignore until after submit.

## What already exists (do not rebuild)

- Vault / markets / combo programs on devnet (ids in the project-state skill). Test USDC `7bEkF8uXGTsS6HHHymVqefvMNMcSuvcf4T6hgXUWQiFN`.
- `lock_parlay` / `faucet` / `withdraw` / `settle` instruction builders in [`apps/web/src/lib/chain.ts`](../apps/web/src/lib/chain.ts).
- Privy `signAndSendTransaction` bridge and Phantom injected fallback.
- Ticket/Combo already send `body.transaction` to the wallet when present.
- Indexer settle crank + `settleComboOnChain`.
- Catalog/books from Polymarket via `npm run index`.

## Gaps this plan closes

1. **Paper still wins.** `acceptCombo` skips `lock_parlay` unless `readVault` already exists; then it debits Neon `HOUSE_ID`. Session can be a display-name cookie with a fake address.
2. **Maker is a formula.** `/api/combos/quote` and `apps/rfq` call `quoteCombo` in-process. Collateral is the house keypair / Neon house cash, not a bot vault.
3. **Signatures are invisible.** Locks and settles may hit chain but the ticket/portfolio do not show explorer links.
4. **Header cash is Neon.** `session.cashMicro` is the book, not `readVault`.
5. **Public RPC 429s** a live demo (`api.devnet.solana.com`).
6. **Settle still papers** if the crank cannot send, and it always uses the derived **house** vault, not Keel.

## Days 1–2 — kill paper (~45% → ~65%)

Code:

- Session on a chain-ready app **requires** a Solana address (Privy id token or Phantom `publicKey`). No `randomAddress()` trade sessions.
- Deposit always `faucet` + `open_vault` for **that** owner; user signs. Confirm writes `cash_micro` from `readVault`.
- `acceptCombo` **always** builds `lock_parlay` for the user vault when `chainStatus().ready`. Missing vault → “Open a vault with Deposit”, not a paper fill.
- Maker account in the lock ix = **Keel vault PDA**, not `bagwork-house`.
- Ticket, Combo, portfolio, header: cash from `/api/vault` (`readVault`). After a lock, show `https://explorer.solana.com/tx/{sig}?cluster=devnet`.
- Withdraw already returns a user-signed tx; show that signature too.

Operator (you, not code):

- Put `SOLANA_PAYER_KEY` + `NEXT_PUBLIC_USDC_MINT` in **`apps/web/.env`** (root `.env` is ignored by `next dev`).
- Claim **Helius** and **OrbitFlare** free RPC from the hackathon page. Set `SOLANA_RPC_URL` and `NEXT_PUBLIC_SOLANA_RPC` to the Helius HTTPS URL. Leave public RPC only as a documented fallback.

## Days 2–4 — Keel bot + settle (~65% → ~85%)

`apps/rfq` becomes the maker process (`npm run rfq`):

- Own keypair: `KEEL_MAKER_KEY` or derived seed `bagwork-keel` from the payer (distinct from `bagwork-house`).
- On boot: `open_vault` + faucet test USDC into **Keel’s** vault.
- Poll `quote_requests` with `status = 'open'`.
- Price with Keel vig `0.968` (Northline/Sable may post as extra rows with 0.94 / 0.9 against the **same** vault).
- If free collateral `<` worst-case payout − net stake, **decline** (leave request unquoted).
- Confirm window: quotes expire in 15s. Accept after expiry = no lock, no fee.
- UI quote path: insert open request → wait up to 12s for bot rows → return those quotes only.

Indexer / cash-out:

- `settle` ix uses **Keel** vault as maker, user vault as taker, fee vault as fee.
- Persist `lock_signature` / `settle_signature` on `combo_positions`.
- After settle, set Neon cash from `readVault`, do not invent house credits.
- Demo path if no market resolves in time: **Cash out** = `settle` outcome `2` (void) so both explorer links exist.

Rehearse: 2-leg Combo (two Polymarket sports/crypto legs inside the 7-day window) → lock tx → cash out or wait for indexer.

## Days 5–6 — demo, not features (~85% → 100%)

- Keep `npm run index`, `npm run rfq`, `npm run dev` up.
- 2–3 min video: Polymarket has no parlays → Combo on Solana → bot quotes → sign lock → explorer → cash out / settle → explorer.
- Submission text: **what is new this week** (user-signed vault, Keel bot, settle crank). One line: “mainnet = same ELF, Circle USDC, no faucet.”
- Wedge line: **parlays on Solana, priced off Polymarket, filled by a bot, settled on-chain.**

## Runbook (demo machine)

```powershell
# apps/web/.env must have DATABASE_URL, SOLANA_PAYER_KEY, NEXT_PUBLIC_USDC_MINT,
# NEXT_PUBLIC_PRIVY_APP_ID, PRIVY_APP_SECRET, SOLANA_RPC_URL, NEXT_PUBLIC_SOLANA_RPC
npm run index   # catalog + settle crank
npm run rfq     # Keel bot
npm run dev     # :3847
```

Optional: `scripts/hackathon-dev.ps1` starts all three.

## Out of scope (explicit)

Mainnet rent, CLOB, Polymarket POST, Kalshi as the story (display extra only), Hyperliquid, Totalis program `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme`.
