import { Prose } from "@/components/marketing";

export default function AboutPage() {
  return (
    <Prose title="About Bagwork" lede="A Solana prediction market and combo vault, rebuilt from the public shape of a HIP-4 exchange.">
      <p>
        Bagwork lists sports, esports, crypto, and economy markets. A single trade buys one outcome on a complete-set book: the prices in a question add up to a dollar. A combo joins two to five outcomes from different questions into one payout.
      </p>
      <h2>What this deployment is</h2>
      <p>
        The app you can click through runs the same rules against a Postgres book: price-time matching, a house that mints complete sets, maker quotes, and worst-case collateral. The Anchor programs in this repo are the on-chain version of those rules. Balances here are paper USDC so the interface can be used without a wallet or a deposit.
      </p>
    </Prose>
  );
}
