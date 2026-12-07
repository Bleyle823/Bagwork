import type { RemoteQuestion } from "./venues";
import { CHART_LINE_COLORS } from "./chart-colors";
import { kalshiClient, polymarketClient, pmxtConfigured } from "./pmxt-bridge";

const POLY_TAGS: [string, string, string][] = [
  ["champions-league", "sports", "Champions League"],
  ["nba", "sports", "NBA"],
  ["nfl", "sports", "NFL"],
  ["epl", "sports", "Premier League"],
  ["laliga", "sports", "La Liga"],
  ["bundesliga", "sports", "Bundesliga"],
  ["ligue-1", "sports", "Ligue 1"],
  ["crypto", "crypto", "Crypto"],
  ["economy", "economics", "Economy"],
  ["esports", "esports", "Esports"],
  ["finance", "finance", "Finance"],
];

const KALSHI_SERIES: [string, string, string][] = [
  ["KXNBAGAME", "sports", "NBA"],
  ["KXNFLGAME", "sports", "NFL"],
  ["KXEPLGAME", "sports", "Premier League"],
  ["KXLALIGAGAME", "sports", "La Liga"],
  ["KXBTCD", "crypto", "Bitcoin"],
];

const COLORS = CHART_LINE_COLORS;

function tenths(probability: number) {
  if (!Number.isFinite(probability)) return 500;
  const p = probability > 1 ? probability / 100 : probability;
  return Math.max(1, Math.min(999, Math.round(p * 1000)));
}

function stillOpen(resolution?: Date) {
  if (!resolution) return false;
  return resolution.getTime() > Date.now();
}

type PmxtEvent = Awaited<
  ReturnType<Awaited<ReturnType<typeof polymarketClient>>["fetchEvents"]>
>[number];

function eventToQuestion(event: PmxtEvent, category: string, subcategory: string, source: "polymarket" | "kalshi"): RemoteQuestion | null {
  if (!event.id || !event.title) return null;
  const markets = [...(event.markets ?? [])];
  if (markets.length === 0) return null;
  const primary = markets.sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0))[0];
  if (!primary || !stillOpen(primary.resolutionDate)) return null;
  const volume = markets.reduce((sum, market) => sum + (market.volume ?? market.volume24h ?? 0), 0);
  const volume24 = event.volume24h ?? primary.volume24h ?? 0;
  if (volume24 < 5_000 && volume < 25_000) return null;

  const id = `${source === "kalshi" ? "ks" : "pm"}-${event.id}`;
  const outcomes = primary.outcomes.slice(0, 6).map((outcome, index) => ({
    id: `${id}-${index}`,
    name: outcome.label,
    shortName: outcome.label.slice(0, 4).toUpperCase(),
    priceTenths: tenths(outcome.price),
    color: COLORS[index % COLORS.length],
    badge: outcome.label.slice(0, 3).toUpperCase(),
    imageUrl: null,
    pin: index < 2,
    tokenId: source === "polymarket" ? outcome.outcomeId : undefined,
    marketTicker: source === "kalshi" ? outcome.outcomeId : primary.contractAddress,
    seriesTicker: (primary.sourceMetadata?.series_ticker as string | undefined) ?? (event.sourceMetadata?.series_ticker as string | undefined),
  }));

  if (outcomes.length < 2 && primary.outcomes.length >= 2) {
    return null;
  }

  const kind = outcomes.length === 2 ? "match" : primary.outcomes.length <= 2 ? "binary" : "futures";
  return {
    id,
    slug: id,
    title: event.title,
    category,
    subcategory,
    kind,
    status: "open",
    closesAt: primary.resolutionDate?.toISOString() ?? null,
    volume,
    imageUrl: event.image ?? primary.image ?? null,
    source,
    externalId: event.id,
    featured: false,
    frequency: category === "crypto" ? "today" : kind === "match" ? "match" : "event",
    live: null,
    outcomes: outcomes.length >= 2 ? outcomes : primary.outcomes.slice(0, 2).map((outcome, index) => ({
      id: `${id}-${index}`,
      name: outcome.label,
      shortName: outcome.label.slice(0, 4).toUpperCase(),
      priceTenths: tenths(outcome.price),
      color: COLORS[index % COLORS.length],
      badge: outcome.label.slice(0, 3).toUpperCase(),
      imageUrl: null,
      pin: true,
      tokenId: source === "polymarket" ? outcome.outcomeId : undefined,
      marketTicker: source === "kalshi" ? outcome.outcomeId : primary.contractAddress,
      seriesTicker: (primary.sourceMetadata?.series_ticker as string | undefined) ?? undefined,
    })),
  };
}

export async function loadPmxtVenues(): Promise<RemoteQuestion[]> {
  if (!pmxtConfigured()) return [];
  const questions: RemoteQuestion[] = [];
  const seen = new Set<string>();

  const polyFetches = POLY_TAGS.map(async ([tag, category, subcategory]) => {
    const events = await (await polymarketClient())
      .fetchEvents({ tags: [tag], status: "active", limit: 4, sort: "volume" })
      .catch(() => [] as PmxtEvent[]);
    return { category, subcategory, events };
  });
  for (const result of await Promise.allSettled(polyFetches)) {
    if (result.status !== "fulfilled") continue;
    for (const event of result.value.events) {
      const question = eventToQuestion(event, result.value.category, result.value.subcategory, "polymarket");
      if (!question || seen.has(question.id)) continue;
      seen.add(question.id);
      questions.push(question);
    }
  }

  const kalshiFetches = KALSHI_SERIES.map(async ([series, category, subcategory]) => {
    const events = await (await kalshiClient())
      .fetchEvents({ series, status: "active", limit: 3, sort: "volume" })
      .catch(() => [] as PmxtEvent[]);
    return { category, subcategory, events };
  });
  for (const result of await Promise.allSettled(kalshiFetches)) {
    if (result.status !== "fulfilled") continue;
    for (const event of result.value.events) {
      const question = eventToQuestion(event, result.value.category, result.value.subcategory, "kalshi");
      if (!question || seen.has(question.id)) continue;
      seen.add(question.id);
      questions.push(question);
    }
  }

  return questions;
}