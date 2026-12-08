export type LiveView = {
  leftScore: number;
  rightScore: number;
  period: string;
  clock: string;
  note: string;
};

export type OutcomeView = {
  id: string;
  questionId: string;
  name: string;
  shortName: string;
  priceTenths: number;
  color: string;
  badge: string;
  pin: boolean;
  imageUrl: string | null;
  sort: number;
};

export type QuestionView = {
  id: string;
  slug: string;
  title: string;
  category: string;
  subcategory: string;
  kind: string;
  status: string;
  closesAt: string | null;
  volumeMicro: number;
  rewards: boolean;
  frequency: string;
  featured: boolean;
  blurb: string | null;
  live: LiveView | null;
  meta: Record<string, string> | null;
  imageUrl: string | null;
  source: "polymarket" | "kalshi";
  exclusionKeys: string[];
  outcomes: OutcomeView[];
};

export type SessionView = {
  accountId: string;
  address: string;
  displayName: string;
  cashMicro: number;
  email?: string | null;
};

export type CandlePoint = {
  outcomeId: string;
  ts: string;
  priceTenths: number;
};

export type FillView = {
  id: string;
  questionId: string;
  outcomeId: string;
  side: string;
  priceTenths: number;
  notionalMicro: number;
  takerName: string;
  createdAt: string;
  title?: string;
};

export type PositionView = {
  outcomeId: string;
  questionId: string;
  questionSlug: string;
  title: string;
  name: string;
  sharesMicro: number;
  costMicro: number;
  priceTenths: number;
  imageUrl?: string | null;
  badge?: string;
  color?: string;
};

export type OrderView = {
  id: string;
  questionId: string;
  questionSlug?: string;
  title: string;
  outcomeId: string;
  name: string;
  side: string;
  priceTenths: number;
  remainingMicro: number;
  reservedMicro: number;
};

export type ComboView = {
  id: string;
  stakeMicro: number;
  payoutMicro: number;
  feeMicro: number;
  multiplier: number;
  status: string;
  makerName: string;
  createdAt: string;
  lockSignature?: string | null;
  settleSignature?: string | null;
  onChain?: boolean;
  legs: {
    questionId: string;
    outcomeId: string;
    title: string;
    name: string;
    priceTenths: number;
    color: string;
    badge: string;
    imageUrl?: string | null;
    side?: "yes" | "no";
  }[];
};

export type QuoteRequestView = {
  id: string;
  status: string;
  stakeMicro: number;
  userCostMicro: number;
  feeMicro: number;
  expiresAt: string;
  legs: ComboView["legs"];
};

export type BoardQuery = {
  category?: string;
  subcategory?: string;
  frequency?: string;
  rewards?: boolean;
  q?: string;
  closing?: string;
  sort?: string;
  venue?: string;
};
