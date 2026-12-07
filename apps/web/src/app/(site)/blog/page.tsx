import { Prose } from "@/components/marketing";

export default function BlogPage() {
  return (
    <Prose title="Blog" lede="How the book, the combo, and the collateral math fit together.">
      <h2>One dollar, every outcome</h2>
      <p>
        Buying Yes does not print money. A complete set of every outcome in a question costs one dollar and pays one dollar to the winner. The touch moves when size trades, and the other outcomes give that move back so the set still sums to a dollar.
      </p>
      <h2>Makers name the payout</h2>
      <p>
        A combo price is not the product of the leg prices. That product is only a hint. Three makers answer with a payout, and the taker keeps the best. The position pays only if every leg wins.
      </p>
      <h2>Less locked</h2>
      <p>
        If two combos cannot both win, the maker&apos;s worst case is the larger loss, not the sum. Bagwork enumerates every compatible set for books of up to twelve positions. That is the same problem the landing page lets you switch on and off.
      </p>
    </Prose>
  );
}
