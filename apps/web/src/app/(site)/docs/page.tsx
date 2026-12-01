import { Prose } from "@/components/marketing";

export default function DocsPage() {
  return (
    <Prose title="Docs" lede="Singles come from Polymarket. Parlays lock and settle on Solana devnet.">
      <h2>Singles</h2>
      <p>A single is one Polymarket outcome. Buy or sell, market or limit. A market order walks resting orders, then the house at the touch. A limit that does not cross rests.</p>
      <h2>Parlays</h2>
      <p>Two to five legs, and no two legs may share an exclusion key. The taker fee is 1% of stake. Odds apply to the net stake. If every leg wins, the payout is reduced by a 1% profit fee. If any leg loses, the stake goes to the maker minus that same fee. A void releases both sides.</p>
      <h2>Vault</h2>
      <p>
        <code>bagwork_vault</code> tracks gross, locked, and free test USDC. <code>bagwork_markets</code> is the single-outcome book. <code>bagwork_combo</code> locks the worst case across open parlays. The longer pages live in the repository under <code>docs/</code>.
      </p>
    </Prose>
  );
}
