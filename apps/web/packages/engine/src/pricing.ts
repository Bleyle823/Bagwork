export const TAKER_FEE_BPS = 100;
export const PROFIT_FEE_BPS = 100;
export const MAX_LEGS = 5;
/** Mapping A: a 1-leg RFQ is how a single trades once the house matcher is off. Combo UI still asks for 2–5. */
export const MIN_LEGS = 1;
export const MAX_MULTIPLIER = 1_000;
export const MIN_BET_MICRO = 1_000_000;
export const MAX_BET_MICRO = 1_000_000_000;
export const COMBO_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** Both sides of a Polymarket book need a real price. Dust / one-sided mids cannot be a Combo leg. */
export function twoSided(tenths: number) {
  return tenths >= 20 && tenths <= 980;
}

/** Unknown close time stays out. Live games (close in the recent past) stay in. */
export function comboWindowOpen(closesAt: Date | string | null | undefined, now = Date.now()) {
  if (!closesAt) return false;
  const t = typeof closesAt === "string" ? Date.parse(closesAt) : closesAt.getTime();
  if (!Number.isFinite(t)) return false;
  if (t < now - 4 * 60 * 60 * 1000) return false;
  return t - now <= COMBO_WINDOW_MS;
}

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
  venue?: "polymarket" | "kalshi";
  marketTicker?: string;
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
  userCostMicro: number;
};

export function takerFee(stakeMicro: number): number {
  return Math.floor((stakeMicro * TAKER_FEE_BPS) / 10_000);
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

/** Makers quote a payout. Odds apply to net stake after the 1% taker fee. */
export function quoteCombo(legs: QuoteLeg[], stakeMicro: number): {
  quotes: MakerQuote[];
  feeMicro: number;
  userCostMicro: number;
  probability: number;
} {
  if (legs.length < MIN_LEGS || legs.length > MAX_LEGS) {
    throw new Error("A combo joins 1 to 5 outcomes.");
  }
  const questions = new Set(legs.map((leg) => leg.questionId));
  if (questions.size !== legs.length) {
    throw new Error("A combo holds one outcome from each market.");
  }
  if (stakeMicro < MIN_BET_MICRO || stakeMicro > MAX_BET_MICRO) {
    throw new Error("Stake must be between $1 and $1,000.");
  }
  const probability = legs.reduce((acc, leg) => acc * (legTenths(leg) / 1000), 1);
  if (probability <= 0) throw new Error("This combo has no price.");

  const feeMicro = takerFee(stakeMicro);
  const userCostMicro = stakeMicro - feeMicro;
  if (legs.some((leg) => !twoSided(legTenths(leg)))) {
    return { quotes: [], feeMicro, userCostMicro, probability };
  }
  const fair = userCostMicro / probability;
  const cap = userCostMicro * MAX_MULTIPLIER;
  const quotes = MAKERS.map((maker) => {
    const payoutMicro = Math.max(userCostMicro + 1, Math.min(cap, Math.floor(fair * maker.vig)));
    return {
      maker: maker.name,
      payoutMicro,
      multiplier: payoutMicro / userCostMicro,
      userCostMicro,
    };
  }).sort((a, b) => b.payoutMicro - a.payoutMicro);

  return { quotes, feeMicro, userCostMicro, probability };
}

export function cashoutBid(payoutMicro: number, probability: number): number {
  if (probability <= 0) return 0;
  return Math.floor(payoutMicro * probability * 0.94);
}

/** Amounts for `lock_parlay(stake, collateral, fee)`. Stake is net of the 1% taker fee. */
export function lockAmounts(betMicro: number, payoutMicro: number) {
  const feeMicro = takerFee(betMicro);
  const userCostMicro = betMicro - feeMicro;
  return {
    feeMicro,
    userCostMicro,
    stake: userCostMicro,
    collateral: payoutMicro - userCostMicro,
  };
}

export function settleKind(results: readonly ("win" | "lose" | "void" | "open")[]): 0 | 1 | 2 | null {
  if (results.some((result) => result === "open")) return null;
  if (results.some((result) => result === "void")) return 2;
  if (results.every((result) => result === "win")) return 0;
  return 1;
}

export function settleCredits(kind: 0 | 1 | 2, betMicro: number, payoutMicro: number) {
  const { userCostMicro, collateral } = lockAmounts(betMicro, payoutMicro);
  if (kind === 2) return { user: betMicro, house: collateral, fee: 0 };
  if (kind === 0) {
    const fee = profitFee(payoutMicro - userCostMicro);
    return { user: payoutMicro - fee, house: 0, fee };
  }
  const fee = profitFee(userCostMicro);
  return { user: 0, house: payoutMicro - fee, fee };
}
