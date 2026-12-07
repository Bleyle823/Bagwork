# Parlay and settlement

Recovered from the public Solana parlay product docs and the app flow at `the reference trading app`. The published third-party program is `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme`. Bagwork does not send transactions to it. The same status machine is implemented in `programs/bagwork-vault`.

REA on that program id needs a local program binary. The public RPC serves account data, not a file REA can open as an ELF. The instruction sequence below is the one the docs and the app agree on. Where they disagree, this note says so.

## Status machine

1. The taker opens a quote request with 1 to 5 legs and a stake. A Polymarket leg is the Gamma `condition_id` plus a side. A Kalshi leg is the market ticker plus a side. Two legs whose `exclusion_keys` overlap are rejected. Singles never go through this path: they trade the Polymarket CLOB mid on the Bagwork book.
2. Makers submit a payout. Odds apply to the stake after the 1% taker fee. The best quote sits on top. A quote expires on its own timestamp.
3. The taker commits. The maker has a few seconds to confirm. If the maker misses, nothing moves and the request stays open.
4. Confirmation locks the taker stake and the maker collateral in one transaction. Status becomes confirmed, then executed.
5. Settlement is one of three paths:
 - Every leg wins. The taker receives the payout minus the 1% profit fee on the profit.
 - Any leg loses. The stake moves to the maker minus the profit fee on the maker's profit.
 - A leg is voided before a loss. Both sides are released, including the taker fee.

The fee rate is stored on the position when it opens. Settlement does not change it.

The indexer reads Polymarket Gamma (`condition_id`, closed `outcomePrices`) and Kalshi (`/markets/{ticker}` `result`) and calls `settle` with win, lose, or void. It does not send transactions to third-party program `58LfwWEnq1aCG2R18voCBF7zzJNtVSWquQBvdaaDFhme`.

## Bagwork instructions

`bagwork_vault` mirrors that lock and the three settlement paths.

| Step | Instruction |
| --- | --- |
| Open a vault | `open_vault` |
| Fund with test USDC | `faucet` or `deposit` |
| Commit | `lock_parlay(stake, collateral)` |
| Resolve | `settle(0 win, 1 lose, 2 void, stake, payout)` |

`bagwork_markets` remains the single-outcome book. A single's outcome id is the Polymarket condition and side. `bagwork_combo` still refuses two legs from one market and locks the worst case. The devnet resolver is an operator crank: the indexer proposes a winner from the venue, and an authority instruction sets it. That is not a trustless bridge.

## Balances

Gross is the USDC credited to the vault. Locked is collateral on open parlays. Free is gross minus locked. Withdrawals only spend free.
