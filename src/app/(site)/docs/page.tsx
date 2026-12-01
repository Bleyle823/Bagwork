import { Prose } from "@/components/marketing";

export default function DocsPage() {
  return (
    <Prose title="Docs" lede="How a trade moves from the ticket to the book, and from a quote to the vault.">
      <h2>Singles</h2>
      <p>Choose buy or sell, market or limit, and a size. A market order walks resting user orders first, then the house size at the touch. A limit that does not cross rests. Selling more than you hold sells what you have.</p>
      <h2>Combos</h2>
      <p>Two to five legs, one outcome per question. Stake is at least $1. The taker fee is 1%. Accepting the best quote debits stake plus fee and opens a position. Cash out takes the current joint chance times the payout, with a 6% haircut.</p>
      <h2>Programs</h2>
      <p>
        <code>bagwork_markets</code> is the order book. <code>bagwork_combo</code> is the vault. Build notes and the collateral algorithm live in PLAN.md in the repo.
      </p>
    </Prose>
  );
}
