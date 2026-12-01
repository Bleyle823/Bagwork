import { safeLogo } from "./logos";

export type RemoteOutcome = {
  id: string;
  name: string;
  shortName: string;
  priceTenths: number;
  color: string;
  badge: string;
  imageUrl: string | null;
  pin: boolean;
  /** Polymarket CLOB token. Used to load the public price history. */
  tokenId?: string;
  history?: { ts: string; priceTenths: number }[];
};

export type RemoteQuestion = {
  id: string;
  slug: string;
  title: string;
  category: string;
  subcategory: string;
  kind: "binary" | "match" | "futures";
  status: "open" | "live";
  closesAt: string | null;
  volume: number;
  imageUrl: string | null;
  source: "polymarket" | "kalshi";
  externalId: string;
  featured: boolean;
  frequency: string;
  /** Markets that share any key cannot be combined. */
  exclusionKeys?: string[];
  live: { leftScore: number; rightScore: number; period: string; clock: string; note: string } | null;
  outcomes: RemoteOutcome[];
};

type Logo = { imageUrl: string; color: string; badge: string };

const COLORS = ["#ff5a1f", "#7c6bff", "#3dd68c", "#f5c16c", "#5aa7ff", "#ff7ab6"];

function slug(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 72);
}

function asList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      return [];
    }
  }
  return [];
}

function tenths(probability: number) {
  if (!Number.isFinite(probability)) return 500;
  return Math.max(1, Math.min(999, Math.round(probability * 1000)));
}

function balance(prices: number[]) {
  const sum = prices.reduce((total, price) => total + price, 0);
  if (sum <= 0) return prices.map(() => Math.max(1, Math.floor(1000 / prices.length)));
  const scaled = prices.map((price) => Math.max(1, Math.min(999, Math.round((price * 1000) / sum))));
  const drift = 1000 - scaled.reduce((total, price) => total + price, 0);
  scaled[0] = Math.max(1, Math.min(999, scaled[0] + drift));
  return scaled;
}

function tokenList(market: PolyMarket) {
  return asList(market.clobTokenIds);
}

function badgeOf(name: string) {
  const letters = name.replace(/[^A-Za-z]/g, "");
  return (letters.slice(0, 3) || "MKT").toUpperCase();
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "bagwork" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

export async function loadHistory(tokenId: string) {
  const body = (await getJson(
    `https://clob.polymarket.com/prices-history?market=${encodeURIComponent(tokenId)}&interval=1d&fidelity=60`,
  )) as { history?: { t?: number; p?: number }[] };
  return (body.history ?? []).slice(-48).flatMap((point) => {
    if (!point.t || !Number.isFinite(point.p)) return [];
    return [{ ts: new Date(point.t * 1000).toISOString(), priceTenths: tenths(point.p ?? 0.5) }];
  });
}

function remember(map: Map<string, Logo>, key: string, logo: Logo) {
  const clean = key.trim().toLowerCase();
  if (clean.length < 2 || map.has(clean)) return;
  map.set(clean, logo);
}

function lookup(map: Map<string, Logo>, name: string): Logo | undefined {
  const clean = name.trim().toLowerCase();
  if (map.has(clean)) return map.get(clean);
  for (const [key, logo] of map) {
    if (clean.includes(key) || key.includes(clean)) return logo;
  }
  return undefined;
}

type PolyTeam = { name?: string; alias?: string; abbreviation?: string; logo?: string; color?: string };
type PolyMarket = {
  id?: string;
  question?: string;
  groupItemTitle?: string;
  outcomes?: unknown;
  outcomePrices?: unknown;
  volume?: number | string;
  endDate?: string;
  icon?: string;
  image?: string;
  clobTokenIds?: unknown;
};
type PolyEvent = {
  id?: string;
  slug?: string;
  title?: string;
  image?: string;
  icon?: string;
  endDate?: string;
  volume?: number | string;
  closed?: boolean;
  ended?: boolean;
  live?: boolean;
  score?: string;
  period?: string;
  teams?: PolyTeam[];
  sport?: { image?: string; name?: string };
  markets?: PolyMarket[];
};

function polymarketQuestion(event: PolyEvent, category: string, subcategory: string, logos: Map<string, Logo>): RemoteQuestion | null {
  if (!event.id || !event.title || event.closed || event.ended) return null;
  const markets = event.markets ?? [];
  if (markets.length === 0) return null;
  const teams = event.teams ?? [];
  for (const team of teams) {
    const logo = safeLogo(team.logo);
    if (!logo || !team.name) continue;
    const record: Logo = { imageUrl: logo, color: team.color || "#2a2a30", badge: (team.abbreviation || badgeOf(team.name)).slice(0, 4).toUpperCase() };
    remember(logos, team.name, record);
    if (team.alias) remember(logos, team.alias, record);
    if (team.abbreviation) remember(logos, team.abbreviation, record);
  }

  const moneyline = markets.find((market) => {
    const names = asList(market.outcomes).map((name) => name.toLowerCase());
    return teams.length >= 2 && teams.every((team) => names.some((name) => name.includes((team.name || "").toLowerCase())));
  });

  const id = `pm-${event.id}`;
  const imageUrl = safeLogo(event.sport?.image) || safeLogo(event.image) || safeLogo(teams[0]?.logo);
  const closesAt = event.endDate || markets[0]?.endDate || null;
  const volume = Number(event.volume) || markets.reduce((sum, market) => sum + Number(market.volume || 0), 0);
  let live: RemoteQuestion["live"] = null;
  if (typeof event.score === "string" && event.score.includes("-")) {
    const [left, right] = event.score.split("-").map((part) => Number(part));
    if (Number.isFinite(left) && Number.isFinite(right)) {
      live = { leftScore: left, rightScore: right, period: String(event.period || ""), clock: "", note: event.live ? "Live" : "" };
    }
  }

  if (moneyline) {
    const names = asList(moneyline.outcomes);
    const prices = balance(asList(moneyline.outcomePrices).map((price) => tenths(Number(price))));
    if (names.length < 2) return null;
    return {
      id,
      slug: id,
      title: event.title,
      category,
      subcategory,
      kind: "match",
      status: event.live ? "live" : "open",
      closesAt,
      volume,
      imageUrl,
      source: "polymarket",
      externalId: String(event.id),
      featured: false,
      frequency: "match",
      live,
      outcomes: names.slice(0, 3).map((name, index) => {
        const known = lookup(logos, name);
        return {
          id: `${id}-${index}`,
          name,
          shortName: known?.badge || badgeOf(name),
          priceTenths: prices[index] ?? 500,
          color: known?.color || COLORS[index % COLORS.length],
          badge: known?.badge || badgeOf(name),
          imageUrl: known?.imageUrl || null,
          pin: true,
          tokenId: tokenList(moneyline)[index],
        };
      }),
    };
  }

  const titled = markets.filter((market) => market.groupItemTitle && asList(market.outcomePrices).length > 0);
  if (titled.length >= 3) {
    const ranked = titled
      .map((market) => ({ market, yes: Number(asList(market.outcomePrices)[0]) }))
      .sort((a, b) => b.yes - a.yes)
      .slice(0, 6);
    const prices = balance(ranked.map((row) => tenths(row.yes)));
    return {
      id,
      slug: id,
      title: event.title,
      category,
      subcategory,
      kind: "futures",
      status: "open",
      closesAt,
      volume,
      imageUrl,
      source: "polymarket",
      externalId: String(event.id),
      featured: false,
      frequency: "futures",
      live: null,
      outcomes: ranked.map((row, index) => {
        const name = row.market.groupItemTitle || "Yes";
        const known = lookup(logos, name);
        return {
          id: `${id}-${index}`,
          name,
          shortName: known?.badge || badgeOf(name),
          priceTenths: prices[index] ?? 1,
          color: known?.color || COLORS[index % COLORS.length],
          badge: known?.badge || badgeOf(name),
          imageUrl: known?.imageUrl || safeLogo(row.market.icon),
          pin: index < 4,
          tokenId: tokenList(row.market)[0],
        };
      }),
    };
  }

  const market = [...markets].sort((a, b) => Math.abs(Number(asList(a.outcomePrices)[0]) - 0.5) - Math.abs(Number(asList(b.outcomePrices)[0]) - 0.5))[0];
  const names = asList(market.outcomes);
  const prices = balance((names.length ? names : ["Yes", "No"]).map((_, index) => tenths(Number(asList(market.outcomePrices)[index]))));
  const label = market.groupItemTitle && market.groupItemTitle !== event.title ? `${event.title}: ${market.groupItemTitle}` : event.title;
  return {
    id,
    slug: id,
    title: label,
    category,
    subcategory,
    kind: "binary",
    status: "open",
    closesAt: market.endDate || closesAt,
    volume: Number(market.volume) || volume,
    imageUrl: safeLogo(market.image) || imageUrl,
    source: "polymarket",
    externalId: String(event.id),
    featured: false,
    frequency: category === "crypto" ? "today" : "daily",
    live: null,
    outcomes: (names.length ? names : ["Yes", "No"]).slice(0, 2).map((name, index) => ({
      id: `${id}-${index}`,
      name,
      shortName: name.slice(0, 8),
      priceTenths: prices[index] ?? 500,
      color: index === 0 ? "#3dd68c" : "#ff7ab6",
      badge: badgeOf(name),
      imageUrl: index === 0 ? safeLogo(market.icon) || imageUrl : null,
      pin: true,
      tokenId: tokenList(market)[index],
    })),
  };
}

type KalshiMarket = {
  ticker?: string;
  title?: string;
  yes_sub_title?: string;
  yes_bid_dollars?: string;
  last_price_dollars?: string;
  close_time?: string;
  volume_fp?: string;
  status?: string;
};
type KalshiEvent = {
  event_ticker?: string;
  title?: string;
  sub_title?: string;
  category?: string;
  mutually_exclusive?: boolean;
  markets?: KalshiMarket[];
};

function kalshiQuestion(event: KalshiEvent, category: string, subcategory: string, logos: Map<string, Logo>): RemoteQuestion | null {
  const markets = (event.markets ?? []).filter((market) => market.status === "active" || !market.status);
  if (!event.event_ticker || !event.title || markets.length === 0) return null;
  const priced = markets
    .map((market) => ({
      market,
      yes: Number(market.yes_bid_dollars || market.last_price_dollars || "0"),
    }))
    .filter((row) => Number.isFinite(row.yes));
  const wins = priced.filter((row) => /wins/i.test(`${row.market.title} ${row.market.yes_sub_title}`));
  const draw = priced.find((row) => /draw|tie/i.test(`${row.market.title} ${row.market.yes_sub_title}`));
  const game = wins.length >= 2 ? [...wins.slice(0, 2), ...(draw && !wins.includes(draw) ? [draw] : [])] : [];
  const chosen = game.length >= 2 ? game : priced.length > 4 ? priced.sort((a, b) => Math.abs(a.yes - 0.5) - Math.abs(b.yes - 0.5)).slice(0, 1) : priced.slice(0, 6);
  if (chosen.length === 0) return null;
  const names = chosen.map((row) => row.market.yes_sub_title || row.market.title || "Yes");
  const binary = chosen.length === 1;
  const yes = tenths(chosen[0].yes);
  const prices = binary ? [yes, Math.max(1, 1000 - yes)] : balance(chosen.map((row) => tenths(row.yes)));
  const id = `ka-${slug(event.event_ticker)}`;
  const outcomes: RemoteOutcome[] = binary
    ? [
        { id: `${id}-yes`, name: "Yes", shortName: "Yes", priceTenths: prices[0], color: "#3dd68c", badge: "YES", imageUrl: lookup(logos, names[0])?.imageUrl || null, pin: true },
        { id: `${id}-no`, name: "No", shortName: "No", priceTenths: prices[1] ?? Math.max(1, 1000 - prices[0]), color: "#ff7ab6", badge: "NO", imageUrl: null, pin: true },
      ]
    : chosen.map((row, index) => {
        const name = names[index].replace(/ wins$/i, "");
        const known = lookup(logos, name);
        return {
          id: `${id}-${index}`,
          name,
          shortName: known?.badge || badgeOf(name),
          priceTenths: prices[index] ?? 1,
          color: known?.color || COLORS[index % COLORS.length],
          badge: known?.badge || badgeOf(name),
          imageUrl: known?.imageUrl || null,
          pin: true,
        };
      });
  if (binary) {
    const drift = 1000 - outcomes.reduce((sum, outcome) => sum + outcome.priceTenths, 0);
    outcomes[1].priceTenths = Math.max(1, Math.min(999, outcomes[1].priceTenths + drift));
  }
  return {
    id,
    slug: id,
    title: binary && names[0] && names[0] !== event.title ? names[0] : event.title,
    category,
    subcategory,
    kind: game.length >= 2 ? "match" : binary ? "binary" : "futures",
    status: "open",
    closesAt: chosen[0].market.close_time || null,
    volume: chosen.reduce((sum, row) => sum + Number(row.market.volume_fp || 0), 0),
    imageUrl: outcomes.find((outcome) => outcome.imageUrl)?.imageUrl || null,
    source: "kalshi",
    externalId: event.event_ticker,
    featured: false,
    frequency: category === "crypto" ? "today" : "match",
    live: null,
    outcomes,
  };
}

const POLY_TAGS: [string, string, string][] = [
  ["nba", "sports", "NBA"],
  ["nfl", "sports", "NFL"],
  ["epl", "sports", "Premier League"],
  ["crypto", "crypto", "Crypto"],
  ["economy", "economics", "Economy"],
  ["esports", "esports", "Esports"],
];

const KALSHI_SERIES: [string, string, string][] = [
  ["KXNBAGAME", "sports", "NBA"],
  ["KXNFLGAME", "sports", "NFL"],
  ["KXEPLGAME", "sports", "Premier League"],
  ["KXBTCD", "crypto", "Bitcoin"],
];

export async function loadVenues(): Promise<RemoteQuestion[]> {
  const logos = new Map<string, Logo>();
  const questions: RemoteQuestion[] = [];
  const seen = new Set<string>();

  const poly = await Promise.allSettled(
    POLY_TAGS.map(async ([tag, category, subcategory]) => {
      const body = await getJson(
        `https://gamma-api.polymarket.com/events?closed=false&limit=6&tag_slug=${tag}&order=volume24hr&ascending=false`,
      );
      return { category, subcategory, events: Array.isArray(body) ? (body as PolyEvent[]) : [] };
    }),
  );
  for (const result of poly) {
    if (result.status !== "fulfilled") continue;
    for (const event of result.value.events) {
      const question = polymarketQuestion(event, result.value.category, result.value.subcategory, logos);
      if (!question || seen.has(question.id)) continue;
      seen.add(question.id);
      question.exclusionKeys = [`${question.source}:${question.externalId}`, question.id];
      questions.push(question);
    }
  }

  const kalshi = await Promise.allSettled(
    KALSHI_SERIES.map(async ([series, category, subcategory]) => {
      const body = (await getJson(
        `https://api.elections.kalshi.com/trade-api/v2/events?limit=4&status=open&with_nested_markets=true&series_ticker=${series}`,
      )) as { events?: KalshiEvent[] };
      return { category, subcategory, events: body.events ?? [] };
    }),
  );
  for (const result of kalshi) {
    if (result.status !== "fulfilled") continue;
    for (const event of result.value.events) {
      const question = kalshiQuestion(event, result.value.category, result.value.subcategory, logos);
      if (!question || seen.has(question.id)) continue;
      seen.add(question.id);
      question.exclusionKeys = [`${question.source}:${question.externalId}`, question.id];
      questions.push(question);
    }
  }

  const featured =
    questions.find((question) => question.source === "polymarket" && question.kind === "match" && question.outcomes.some((outcome) => outcome.tokenId)) ??
    questions.find((question) => question.kind === "match" && question.category === "sports" && question.outcomes.some((outcome) => outcome.imageUrl));
  if (featured) {
    featured.featured = true;
    await Promise.all(
      featured.outcomes.slice(0, 4).map(async (outcome) => {
        if (!outcome.tokenId) return;
        outcome.history = await loadHistory(outcome.tokenId).catch(() => []);
      }),
    );
  }
  return questions;
}
