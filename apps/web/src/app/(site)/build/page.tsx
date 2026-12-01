import { Prose } from "@/components/marketing";

export default function BuildPage() {
  return (
    <Prose title="Build on Bagwork" lede="Any app can offer the same combos. The vault does not care which interface sent the legs.">
      <p>Read markets from the questions and outcomes tables, or from the chain accounts once the programs are deployed. A combo is a list of market keys and outcome indexes, a stake, and a payout a maker signed up for.</p>
      <h2>What you implement</h2>
      <ul>
        <li>A slip that refuses two outcomes from the same question.</li>
        <li>A quote request. Makers return a payout, not a probability.</li>
        <li>A fill that locks the maker&apos;s worst-case loss, not the sum of every payout.</li>
      </ul>
      <p>The TypeScript in src/lib is the reference client for those three steps. The Rust programs are the settlement copy.</p>
    </Prose>
  );
}
