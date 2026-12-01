export const TAKER_FEE_BPS = 100;
export const PROFIT_FEE_BPS = 100;
export const MAX_LEGS = 5;
export const MIN_LEGS = 2;
export const MAX_MULTIPLIER = 50;

export const MAKERS = [
  { name: "Keel", vig: 0.968 },
  { name: "Northline", vig: 0.94 },
  { name: "Sable", vig: 0.9 },
] as const;

export type QuoteLeg = {
  questionId: string;
  outcomeId: string;
  priceTenths: number;
  title: string;
  name: string;
  color: string;
  badge: string;
  side?: "yes" | "no";
};

/** A No leg is the complement of the outcome's price, still inside 0.1c–99.9c. */
export function legTenths(leg: QuoteLeg): number {
  if (leg.side !== "no") return leg.priceTenths;
  return Math.min(999, Math.max(1, 1000 - leg.priceTenths));
}

export type MakerQuote = {
  maker: string;
  payoutMicro: number;
  multiplier: number;
};

export function takerFee(stakeMicro: number): number {
  return Math.ceil((stakeMicro * TAKER_FEE_BPS) / 10_000);
}

/** 1% of the winner's profit, frozen at the rate that applied when the position opened. */
export function profitFee(profitMicro: number): number {
  if (profitMicro <= 0) return 0;
  return Math.floor((profitMicro * PROFIT_FEE_BPS) / 10_000);
}

/** Two markets cannot share a parlay when any exclusion key overlaps. */
export function exclusionOverlap(left: readonly string[], right: readonly string[]): boolean {
  const keys = new Set(left);
  return right.some((key) => keys.has(key));
}

/** Makers quote a payout. The taker takes the best. Joint price is not the quote. */
export function quoteCombo(legs: QuoteLeg[], stakeMicro: number): {
  quotes: MakerQuote[];
  feeMicro: number;
  probability: number;
} {
  if (legs.length < MIN_LEGS || legs.length > MAX_LEGS) {
    throw new Error("A combo joins 2 to 5 outcomes.");
  }
  const questions = new Set(legs.map((leg) => leg.questionId));
  if (questions.size !== legs.length) {
    throw new Error("A combo holds one outcome from each market.");
  }
  if (stakeMicro < 1_000_000 || stakeMicro > 10_000_000_000) {
    throw new Error("Stake must be between $1 and $10,000.");
  }
  const probability = legs.reduce((acc, leg) => acc * (legTenths(leg) / 1000), 1);
  if (probability <= 0) throw new Error("This combo has no price.");

  const fair = stakeMicro / probability;
  const cap = stakeMicro * MAX_MULTIPLIER;
  const quotes = MAKERS.map((maker) => {
    const payoutMicro = Math.max(stakeMicro, Math.min(cap, Math.floor(fair * maker.vig)));
    return {
      maker: maker.name,
      payoutMicro,
      multiplier: payoutMicro / stakeMicro,
    };
  }).sort((a, b) => b.payoutMicro - a.payoutMicro);

  return { quotes, feeMicro: takerFee(stakeMicro), probability };
}

export function cashoutBid(payoutMicro: number, probability: number): number {
  if (probability <= 0) return 0;
  return Math.floor(payoutMicro * probability * 0.94);
}
