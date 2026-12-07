import { Prose } from "@/components/marketing";

export default function DocsPage() {
  return (
    <Prose title="Docs" lede="Singles come from Polymarket. Parlays lock and settle on Solana devnet.">
      <h2>Singles</h2>
      <p>The board is one catalog: Polymarket and Kalshi markets, filterable by venue. A Combo is 1–5 legs from that catalog, including mixed venues, as long as <code>exclusion_keys</code> do not overlap (same event, same-game books, or a cross-venue copy of a match). Prices and resolution come from those venues. The position is synthetic: USDC locks in <code>bagwork_vault</code> on Solana. Nothing is posted to Polymarket or Kalshi. Ticket Buy/Sell is a 1-leg Combo. Limit waits on <code>bagwork_markets</code>.</p>
      <h2>Parlays</h2>
      <p>Two to five legs from Polymarket (<code>condition_id</code>) and Kalshi (market ticker). No two legs may share an exclusion key. Makers quote a payout. Commit locks the taker stake and maker collateral in <code>bagwork_vault</code> via vault lock instructions on Solana. The taker fee is 1% of stake. If every leg wins, the payout is reduced by a 1% profit fee. If any leg loses, the stake goes to the maker minus that same fee. A void releases both sides, fee included. Status goes request → quote → commit → executed → settled.</p>
      <h2>Vault</h2>
      <p>
        <code>bagwork_vault</code> tracks gross, locked, and free test USDC. <code>bagwork_markets</code> (<code>GHdTxQepFjVLxztDxJtaVAmaygtmafZ9KzrJ5RfDk6A7</code>) is the single-outcome book. <code>bagwork_combo</code> (<code>6w31dMzEYoqeMFSbFdBrfHbNArwUZPCYQjKLaPAfdhJa</code>) locks the worst case across open parlays. The longer write-up is <code>docs/parlay-workflow.md</code>.
      </p>
      <h2>Sign-in</h2>
      <p>Sign in with email, Google, or Phantom through Reown AppKit. The session is the connected Solana address. Deposit mints test USDC on devnet. Nothing here is a mainnet transfer.</p>
      <h2>Hosted docs</h2>
      <p>A Mintlify deployment named for Bagwork is not connected in this workspace, so this page is the product docs. Diagrams live in <code>docs/diagrams</code>.</p>
    </Prose>
  );
}