import { exclusionOverlap } from "@bagwork/engine";

export type VenueName = "polymarket" | "kalshi";

export type ParlayLeg = {
  questionId: string;
  outcomeId: string;
  exclusionKeys?: string[];
};

export function venueOf(value: string | null | undefined): VenueName {
  return value === "kalshi" ? "kalshi" : "polymarket";
}

export function venueLabel(value: VenueName) {
  return value === "kalshi" ? "Kalshi" : "Polymarket";
}

export function keysOf(leg: ParlayLeg) {
  return leg.exclusionKeys?.length ? leg.exclusionKeys : [leg.questionId];
}

export function comboConflict(existing: ParlayLeg[], next: ParlayLeg) {
  if (existing.some((leg) => leg.questionId === next.questionId && leg.outcomeId === next.outcomeId)) {
    return null;
  }
  if (existing.some((leg) => leg.questionId === next.questionId)) {
    return "A Combo holds one outcome from each market.";
  }
  if (existing.some((leg) => exclusionOverlap(keysOf(leg), keysOf(next)))) {
    return "Those markets cannot share a Combo. They are the same event or a correlated book.";
  }
  return null;
}

export function slipFromQuestion(
  question: {
    id: string;
    title: string;
    source?: VenueName;
    exclusionKeys?: string[];
  },
  outcome: {
    id: string;
    name: string;
    priceTenths: number;
    color: string;
    badge: string;
    imageUrl?: string | null;
  },
  side: "yes" | "no",
) {
  return {
    questionId: question.id,
    outcomeId: outcome.id,
    title: question.title,
    name: outcome.name,
    priceTenths: outcome.priceTenths,
    color: outcome.color,
    badge: outcome.badge,
    imageUrl: outcome.imageUrl,
    side,
    venue: question.source ?? "polymarket",
    exclusionKeys: question.exclusionKeys ?? [question.id],
  };
}
