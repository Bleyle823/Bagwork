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
  /** Polymarket CLOB token. Used to load the public price history and book. */
  tokenId?: string;
  /** Polymarket condition_id or Kalshi ticker. Parlay legs settle against this. */
  marketTicker?: string;
  /** Kalshi series ticker, needed for candlesticks. */
  seriesTicker?: string;
  book?: { bids: { price: number; qty: number }[]; asks: { price: number; qty: number }[] };
  history?: { ts: string; priceTenths: number }[];
};

export type HistoryRange = "1h" | "6h" | "1d" | "1w" | "max";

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

function kalshiLine(ticker: string) {
  if (/SPREAD/i.test(ticker)) return "spread";
  if (/TOTAL|OVERUNDER/i.test(ticker)) return "total";
  return "moneyline";
}

function cryptoAsset(title: string) {
  const text = title.toLowerCase();
  if (/\b(bitcoin|btc)\b/.test(text)) return "btc";
  if (/\b(ethereum|eth)\b/.test(text)) return "eth";
  if (/\b(solana|sol)\b/.test(text)) return "sol";
  return null;
}

function sportsGameKey(question: Pick<RemoteQuestion, "category" | "subcategory" | "title" | "closesAt">) {
  if (question.category !== "sports" && question.category !== "esports") return null;
  const parts = question.title.split(/\s+vs\.?\s+/i);
  if (parts.length !== 2) return null;
  const day = (question.closesAt || "").slice(0, 10) || "open";
  const teams = parts.map((part) => part.toLowerCase().replace(/[^a-z0-9]+/g, "")).filter(Boolean).sort();
  if (teams.length !== 2) return null;
  return `game:${slug(question.subcategory)}:${day}:${teams.join("|")}`;
}

/** Exclusion keys: same event, same-game books, and cross-venue copies of a match cannot share a Combo. */
export function parlayKeys(question: RemoteQuestion): string[] {
  const keys = new Set<string>([question.id, `fam:${question.source}:${question.externalId}`]);
  const game = sportsGameKey(question);
  if (game) keys.add(game);
  if (question.source === "kalshi") {
    const ticker = question.outcomes.find((outcome) => outcome.marketTicker)?.marketTicker ?? "";
    const line = kalshiLine(ticker);
    const event = question.externalId;
    keys.add(`kp:kalshi:${event}:${line}`);
    if (line === "moneyline") keys.add(`kp:kalshi:${event}:moneyline|spread`);
    if (line === "spread") keys.add(`kp:kalshi:${event}:moneyline|spread`);
    if (line === "total") keys.add(`kp:kalshi:${event}:moneyline|total`);
  }
  if (question.source === "polymarket" && question.kind !== "match") {
    const asset = cryptoAsset(question.title);
    const day = (question.closesAt || "").slice(0, 10);
    if (asset && day) keys.add(`grp:polymarket:${asset}:${day}`);
  }
  return [...keys];
}

type Logo = { imageUrl: string; color: string; badge: string; name?: string };

const COLORS = ["#7c6bff", "#3dd68c", "#f5c16c", "#5aa7ff", "#ff7ab6", "#c4b6ff"];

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

const HISTORY_QUERY: Record<HistoryRange, { interval: string; fidelity: number }> = {
  "1h": { interval: "1h", fidelity: 1 },
  "6h": { interval: "6h", fidelity: 1 },
  "1d": { interval: "1d", fidelity: 5 },
  "1w": { interval: "1w", fidelity: 30 },
  max: { interval: "1w", fidelity: 60 },
};

function historyPoints(body: { history?: { t?: number; p?: number }[] }) {
  return (body.history ?? []).flatMap((point) => {
    if (!point.t || !Number.isFinite(point.p)) return [];
    return [{ ts: new Date(point.t * 1000).toISOString(), priceTenths: tenths(point.p ?? 0.5) }];
  });
}

export async function loadHistory(tokenId: string, range: HistoryRange = "1d") {
  const { pmxtConfigured, pmxtHistory } = await import("./pmxt-bridge");
  if (pmxtConfigured()) {
    try {
      const points = await pmxtHistory(tokenId, "polymarket", range);
      if (points.length > 0) return points;
    } catch {
      /* fall through to CLOB */
    }
  }
  const { interval, fidelity } = HISTORY_QUERY[range];
  const body = (await getJson(
    `https://clob.polymarket.com/prices-history?market=${encodeURIComponent(tokenId)}&interval=${interval}&fidelity=${fidelity}`,
  )) as { history?: { t?: number; p?: number }[] };
  return historyPoints(body);
}

/** Merge a week of coarse points with a day of fine points so ALL + 1D both look real. */
export async function loadHistoryBackfill(tokenId: string) {
  const { pmxtConfigured, pmxtHistoryBackfill } = await import("./pmxt-bridge");
  if (pmxtConfigured()) {
    try {
      const points = await pmxtHistoryBackfill(tokenId, "polymarket");
      if (points.length > 0) return points;
    } catch {
      /* fall through */
    }
  }
  const [week, day] = await Promise.all([loadHistory(tokenId, "max"), loadHistory(tokenId, "1d")]);
  const map = new Map<number, number>();
  for (const point of [...week, ...day]) map.set(Date.parse(point.ts), point.priceTenths);
  return [...map.entries()]
    .sort((left, right) => left[0] - right[0])
    .map(([ts, priceTenths]) => ({ ts: new Date(ts).toISOString(), priceTenths }));
}

export async function loadKalshiHistory(seriesTicker: string, ticker: string, period: 1 | 60 | 1440 = 60) {
  const { pmxtConfigured, pmxtHistory } = await import("./pmxt-bridge");
  if (pmxtConfigured()) {
    try {
      const range = period === 1 ? "1d" : period === 60 ? "1w" : "max";
      const points = await pmxtHistory(ticker, "kalshi", range);
      if (points.length > 0) return points;
    } catch {
      /* fall through */
    }
  }
  const end = Math.floor(Date.now() / 1000);
  const start = end - (period === 1 ? 3 * 86_400 : period === 60 ? 21 * 86_400 : 365 * 86_400);
  const hosts = ["https://api.elections.kalshi.com", "https://api.elections.kalshi.com"];
  const path = `/trade-api/v2/series/${encodeURIComponent(seriesTicker)}/markets/${encodeURIComponent(ticker)}/candlesticks?start_ts=${start}&end_ts=${end}&period_interval=${period}`;
  const body = (await getJson(`${hosts[0]}${path}`).catch(() =>
    getJson(`https://external-api.kalshi.com${path}`),
  )) as {
    candlesticks?: {
      end_period_ts?: number;
      price?: { close_dollars?: string; close?: number };
      yes_bid?: { close_dollars?: string };
      close?: number;
    }[];
  };
  return (body.candlesticks ?? []).flatMap((candle) => {
    const ts = candle.end_period_ts;
    const close = Number(candle.price?.close_dollars ?? candle.yes_bid?.close_dollars ?? candle.close ?? candle.price?.close);
    if (!ts || !Number.isFinite(close)) return [];
    const probability = close > 1 ? close / 100 : close;
    return [{ ts: new Date(ts * 1000).toISOString(), priceTenths: tenths(probability) }];
  });
}

type ClobLevel = { price?: string; size?: string };

export async function loadClobBook(tokenId: string) {
  const { pmxtConfigured, pmxtPolymarketBook } = await import("./pmxt-bridge");
  if (pmxtConfigured()) {
    try {
      const book = await pmxtPolymarketBook(tokenId);
      if (book.bids.length || book.asks.length) return book;
    } catch {
      /* fall through */
    }
  }
  const body = (await getJson(`https://clob.polymarket.com/book?token_id=${encodeURIComponent(tokenId)}`)) as {
    bids?: ClobLevel[];
    asks?: ClobLevel[];
  };
  const toLevels = (rows: ClobLevel[] | undefined) =>
    (rows ?? [])
      .map((row) => ({ price: tenths(Number(row.price)), qty: Math.round(Number(row.size || 0) * 1_000_000) }))
      .filter((row) => row.price >= 1 && row.price <= 999 && row.qty > 0);
  const bids = toLevels(body.bids);
  const asks = toLevels(body.asks);
  const bestBid = bids.at(-1)?.price;
  const bestAsk = asks.at(-1)?.price;
  const mid = bestBid && bestAsk ? Math.round((bestBid + bestAsk) / 2) : (bestAsk ?? bestBid);
  return { bids, asks, mid: mid && mid >= 1 && mid <= 999 ? mid : null };
}

function kalshiLevels(rows: unknown): { price: number; qty: number }[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    const pair = Array.isArray(row) ? row : null;
    const priceRaw = pair ? Number(pair[0]) : Number((row as { price?: string }).price);
    const sizeRaw = pair ? Number(pair[1]) : Number((row as { size?: string }).size);
    if (!Number.isFinite(priceRaw) || !Number.isFinite(sizeRaw) || sizeRaw <= 0) return [];
    const probability = priceRaw > 1 ? priceRaw / 100 : priceRaw;
    return [{ price: tenths(probability), qty: Math.round(sizeRaw * 1_000_000) }];
  });
}

export async function loadKalshiBook(ticker: string) {
  const { pmxtConfigured, pmxtKalshiBook } = await import("./pmxt-bridge");
  if (pmxtConfigured()) {
    try {
      const book = await pmxtKalshiBook(ticker);
      if (book.bids.length || book.asks.length) return book;
    } catch {
      /* fall through */
    }
  }
  const body = (await getJson(
    `https://api.elections.kalshi.com/trade-api/v2/markets/${encodeURIComponent(ticker)}/orderbook?depth=12`,
  ).catch(() =>
    getJson(`https://external-api.kalshi.com/trade-api/v2/markets/${encodeURIComponent(ticker)}/orderbook?depth=12`),
  )) as {
    orderbook?: { yes?: unknown; no?: unknown };
    orderbook_fp?: { yes_dollars?: unknown; no_dollars?: unknown };
  };
  const yes = kalshiLevels(body.orderbook_fp?.yes_dollars ?? body.orderbook?.yes);
  const no = kalshiLevels(body.orderbook_fp?.no_dollars ?? body.orderbook?.no);
  const asks = no
    .map((level) => ({ price: Math.max(1, Math.min(999, 1000 - level.price)), qty: level.qty }))
    .sort((left, right) => left.price - right.price);
  const bids = yes.sort((left, right) => right.price - left.price);
  const bestBid = bids[0]?.price;
  const bestAsk = asks[0]?.price;
  const mid = bestBid && bestAsk ? Math.round((bestBid + bestAsk) / 2) : (bestAsk ?? bestBid);
  return { bids: bids.slice(0, 12), asks: asks.slice(0, 12), mid: mid && mid >= 1 && mid <= 999 ? mid : null };
}

export type VenueResult = "win" | "lose" | "void" | "open";

export async function resolveVenueLeg(input: {
  venue?: string;
  marketTicker?: string;
  side?: "yes" | "no";
}): Promise<VenueResult> {
  const side = input.side === "no" ? "no" : "yes";
  const { pmxtConfigured, pmxtResolveLeg } = await import("./pmxt-bridge");
  if (pmxtConfigured()) {
    try {
      return await pmxtResolveLeg(input);
    } catch {
      /* fall through */
    }
  }
  if (input.venue === "polymarket" && input.marketTicker) {
    const body = await getJson(`https://gamma-api.polymarket.com/markets?condition_id=${encodeURIComponent(input.marketTicker)}`);
    const market = Array.isArray(body) ? (body[0] as PolyMarket | undefined) : undefined;
    if (!market || !market.closed) return "open";
    const yes = Number(asList(market.outcomePrices)[0]);
    if (!Number.isFinite(yes)) return "open";
    if (yes >= 0.99) return side === "yes" ? "win" : "lose";
    if (yes <= 0.01) return side === "yes" ? "lose" : "win";
    return "void";
  }
  if (input.venue === "kalshi" && input.marketTicker) {
    const body = (await getJson(`https://api.elections.kalshi.com/trade-api/v2/markets/${encodeURIComponent(input.marketTicker)}`)) as {
      market?: { status?: string; result?: string };
    };
    const market = body.market;
    if (!market || (market.status !== "settled" && market.status !== "finalized")) return "open";
    const result = (market.result ?? "").toLowerCase();
    if (result === "yes") return side === "yes" ? "win" : "lose";
    if (result === "no") return side === "yes" ? "lose" : "win";
    if (result === "void" || result === "all_void") return "void";
  }
  return "open";
}

async function paintBooks(questions: RemoteQuestion[]) {
  const poly = questions.flatMap((question) => question.outcomes.filter((outcome) => outcome.tokenId)).slice(0, 80);
  const kalshi = questions
    .filter((question) => question.source === "kalshi")
    .flatMap((question) => question.outcomes.filter((outcome) => outcome.marketTicker))
    .slice(0, 40);
  for (let index = 0; index < poly.length; index += 6) {
    await Promise.all(
      poly.slice(index, index + 6).map(async (outcome) => {
        if (!outcome.tokenId) return;
        const book = await loadClobBook(outcome.tokenId).catch(() => null);
        if (!book) return;
        outcome.book = { bids: book.bids.slice(0, 8), asks: book.asks.slice(0, 8) };
        if (book.mid) outcome.priceTenths = book.mid;
      }),
    );
  }
  const seen = new Set<string>();
  for (let index = 0; index < kalshi.length; index += 4) {
    await Promise.all(
      kalshi.slice(index, index + 4).map(async (outcome) => {
        if (!outcome.marketTicker || seen.has(outcome.marketTicker)) return;
        seen.add(outcome.marketTicker);
        const book = await loadKalshiBook(outcome.marketTicker).catch(() => null);
        if (!book) return;
        for (const row of kalshi.filter((item) => item.marketTicker === outcome.marketTicker)) {
          const inverted = /no/i.test(row.badge) || /^no$/i.test(row.name);
          row.book = inverted
            ? {
                bids: book.asks.map((level) => ({ price: Math.max(1, 1000 - level.price), qty: level.qty })),
                asks: book.bids.map((level) => ({ price: Math.max(1, 1000 - level.price), qty: level.qty })),
              }
            : { bids: book.bids.slice(0, 8), asks: book.asks.slice(0, 8) };
          if (book.mid) row.priceTenths = inverted ? Math.max(1, 1000 - book.mid) : book.mid;
        }
      }),
    );
  }
}

function foldName(name: string) {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(fc|cf|sc|afc|fk|ac|ud|cd)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ wins$/, "");
}

function remember(map: Map<string, Logo>, key: string, logo: Logo) {
  for (const clean of [key.trim().toLowerCase(), foldName(key)]) {
    if (clean.length < 2 || map.has(clean)) continue;
    map.set(clean, logo);
  }
}

const GENERIC_CITY = new Set(["real", "club", "inter", "sporting", "deportivo", "union", "madrid", "paris", "united", "city"]);
const RESERVED_OUTCOME = /^(yes|no|draw|tie|over|under)$/i;
const NBA_CITY: Record<string, string> = {
  atl: "Atlanta",
  bkn: "Brooklyn",
  bos: "Boston",
  cha: "Charlotte",
  chi: "Chicago",
  cle: "Cleveland",
  dal: "Dallas",
  den: "Denver",
  det: "Detroit",
  gsw: "Golden State",
  hou: "Houston",
  ind: "Indiana",
  lac: "Los Angeles Clippers",
  lal: "Los Angeles Lakers",
  mem: "Memphis",
  mia: "Miami",
  mil: "Milwaukee",
  min: "Minnesota",
  nop: "New Orleans",
  nyk: "New York",
  okc: "Oklahoma City",
  orl: "Orlando",
  phi: "Philadelphia",
  phx: "Phoenix",
  por: "Portland",
  sac: "Sacramento",
  sas: "San Antonio",
  tor: "Toronto",
  uta: "Utah",
  was: "Washington",
};

function indexTeam(logos: Map<string, Logo>, record: Logo, name: string, alias?: string | null, abbreviation?: string | null, league?: string) {
  remember(logos, name, record);
  if (alias) remember(logos, alias, record);
  if (abbreviation && !RESERVED_OUTCOME.test(abbreviation)) remember(logos, abbreviation, record);
  for (const source of [name, alias].filter((value): value is string => Boolean(value))) {
    const parts = foldName(source).split(" ").filter((part) => part.length >= 3);
    if (parts.length >= 2) {
      const nickname = parts[parts.length - 1];
      const city = parts.slice(0, -1).join(" ");
      if (nickname.length >= 4 && !GENERIC_CITY.has(nickname)) remember(logos, nickname, record);
      if (city.length >= 4 && !GENERIC_CITY.has(city)) remember(logos, city, record);
    }
    for (const token of parts) {
      if (token.length >= 5 && !GENERIC_CITY.has(token)) remember(logos, token, record);
    }
  }
  if (foldName(name) === "athletic club" || foldName(alias || "") === "athletic") remember(logos, "Bilbao", record);
  const city = abbreviation ? NBA_CITY[abbreviation.toLowerCase()] : undefined;
  if (league === "nba" && city) remember(logos, city, record);
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isBarcelona(name: string) {
  const folded = foldName(name);
  return folded === "barcelona" || folded === "barca" || folded.includes("barcelona");
}

function outcomeImage(logos: Map<string, Logo>, name: string, fallback: string | null = null) {
  if (isBarcelona(name)) return "/brand/fc-barcelona.png";
  return lookup(logos, name)?.imageUrl || fallback;
}

function lookup(map: Map<string, Logo>, name: string): Logo | undefined {
  if (RESERVED_OUTCOME.test(name.trim())) return undefined;
  const clean = name.trim().toLowerCase().replace(/ wins$/i, "");
  const folded = foldName(name);
  if (map.has(clean)) return map.get(clean);
  if (map.has(folded)) return map.get(folded);
  let best: Logo | undefined;
  let bestLen = 0;
  for (const [key, logo] of map) {
    if (key === clean || key === folded) return logo;
    if (key.length < 4 || folded.length < 4) continue;
    const keyWord = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(key)}(?:$|[^a-z0-9])`);
    const nameWord = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(folded)}(?:$|[^a-z0-9])`);
    if ((keyWord.test(folded) || nameWord.test(key)) && key.length > bestLen) {
      best = logo;
      bestLen = key.length;
    }
  }
  return best;
}

function namesTeam(outcomeName: string, teamName: string) {
  const team = foldName(teamName);
  const outcome = foldName(outcomeName);
  if (team.length < 3 || outcome.length < 3) return false;
  return outcome === team || outcome.includes(team) || team.includes(outcome);
}

async function loadTeamLogos(logos: Map<string, Logo>) {
  const leagues = ["nfl", "nba", "nhl", "mlb", "mls", "epl", "lal", "bun", "fl1", "sea", "ucl", "uel", "csgo"];
  const results = await Promise.allSettled(
    leagues.map((league) => getJson(`https://gamma-api.polymarket.com/teams?limit=500&league=${encodeURIComponent(league)}`)),
  );
  for (let index = 0; index < results.length; index++) {
    const result = results[index];
    if (result.status !== "fulfilled" || !Array.isArray(result.value)) continue;
    for (const team of result.value as PolyTeam[]) {
      const logo = safeLogo(team.logo);
      if (!logo || !team.name) continue;
      const record: Logo = {
        imageUrl: logo,
        color: team.color || "#2a2a30",
        badge: (team.abbreviation || badgeOf(team.name)).slice(0, 4).toUpperCase(),
        name: team.name,
      };
      indexTeam(logos, record, team.name, team.alias, team.abbreviation, leagues[index]);
    }
  }
}

function seedLocalLogos(logos: Map<string, Logo>) {
  const marks: [string, string][] = [
    ["DFB-Pokal", "/brand/dfb-pokal.png"],
    ["Bundesliga", "/brand/bundesliga.png"],
    ["Ligue 1", "/brand/ligue-1.png"],
    ["Kalshi", "/brand/kalshi.png"],
    ["Polymarket", "/brand/polymarket.png"],
    ["Bitcoin", "/brand/bitcoin.svg"],
  ];
  for (const [name, imageUrl] of marks) {
    remember(logos, name, { imageUrl, color: "#2a2a30", badge: badgeOf(name).slice(0, 4).toUpperCase(), name });
  }
}

async function loadLeagueLogos(logos: Map<string, Logo>) {
  const body = await getJson("https://gamma-api.polymarket.com/sports");
  if (!Array.isArray(body)) return;
  const aliases: Record<string, string[]> = {
    nfl: ["NFL"],
    nba: ["NBA"],
    epl: ["Premier League"],
    lal: ["La Liga", "LaLiga"],
    bun: ["Bundesliga"],
    fl1: ["Ligue 1"],
    ucl: ["Champions League", "UEFA Champions League"],
  };
  for (const sport of body as { name?: string; sport?: string; image?: string }[]) {
    const image = safeLogo(sport.image);
    if (!image || !sport.name) continue;
    const record: Logo = { imageUrl: image, color: "#2a2a30", badge: badgeOf(sport.name).slice(0, 4).toUpperCase(), name: sport.name };
    remember(logos, sport.name, record);
    if (sport.sport) remember(logos, sport.sport, record);
    for (const alias of aliases[sport.sport ?? ""] ?? []) remember(logos, alias, record);
  }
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
  conditionId?: string;
  closed?: boolean;
};
type PolyEvent = {
  id?: string;
  slug?: string;
  title?: string;
  image?: string;
  icon?: string;
  endDate?: string;
  volume?: number | string;
  volume24hr?: number | string;
  closed?: boolean;
  ended?: boolean;
  live?: boolean;
  score?: string;
  period?: string;
  teams?: PolyTeam[];
  sport?: { image?: string; name?: string };
  markets?: PolyMarket[];
};

function stillOpen(iso: string | null | undefined) {
  if (!iso) return false;
  const t = Date.parse(iso);
  return Number.isFinite(t) && t > Date.now();
}

function liquidEnough(volume: number, volume24hr = 0) {
  return volume24hr >= 5_000 || volume >= 25_000;
}

function placeholderName(name: string) {
  const clean = name.trim().toLowerCase();
  return /^(other|field|draw|yes|no|team [a-z0-9]+)$/.test(clean) || /\b(other|another) team\b/.test(clean);
}

function namedOutcome(market: PolyMarket) {
  const fromQuestion = (market.question || "").match(/^Will (.+?) (?:win|be|finish)/i)?.[1]?.trim();
  const title = market.groupItemTitle?.trim();
  if (title && !placeholderName(title)) return title;
  if (fromQuestion && !placeholderName(fromQuestion)) return fromQuestion;
  return title || fromQuestion || "";
}

function polymarketQuestion(event: PolyEvent, category: string, subcategory: string, logos: Map<string, Logo>): RemoteQuestion | null {
  if (!event.id || !event.title || event.closed || event.ended) return null;
  if (/more markets|exact score/i.test(event.title)) return null;
  if (!event.endDate || !stillOpen(event.endDate)) return null;
  const markets = event.markets ?? [];
  if (markets.length === 0) return null;
  const teams = event.teams ?? [];
  for (const team of teams) {
    const logo = safeLogo(team.logo);
    if (!logo || !team.name) continue;
    const record: Logo = { imageUrl: logo, color: team.color || "#2a2a30", badge: (team.abbreviation || badgeOf(team.name)).slice(0, 4).toUpperCase(), name: team.name };
    indexTeam(logos, record, team.name, team.alias, team.abbreviation);
  }

  const moneyline = markets.find((market) => {
    const names = asList(market.outcomes).map((name) => name.toLowerCase());
    return teams.length >= 2 && teams.every((team) => names.some((name) => namesTeam(name, team.name || "") || namesTeam(name, team.alias || "")));
  });

  const id = `pm-${event.id}`;
  const leagueMark = ["DFB-Pokal", "Bundesliga", "Ligue 1"].includes(subcategory) ? lookup(logos, subcategory)?.imageUrl : null;
  const imageUrl =
    leagueMark ||
    safeLogo(event.image) ||
    safeLogo(event.icon) ||
    safeLogo(event.sport?.image) ||
    lookup(logos, subcategory)?.imageUrl ||
    safeLogo(teams[0]?.logo);
  if (imageUrl) {
    remember(logos, subcategory, { imageUrl, color: "#2a2a30", badge: badgeOf(subcategory).slice(0, 4).toUpperCase() });
    if (event.sport?.name) remember(logos, event.sport.name, { imageUrl, color: "#2a2a30", badge: badgeOf(event.sport.name).slice(0, 4).toUpperCase() });
  }
  const closesAt = event.endDate || markets[0]?.endDate || null;
  const volume24hr = Number(event.volume24hr) || 0;
  const volume = Number(event.volume) || markets.reduce((sum, market) => sum + Number(market.volume || 0), 0);
  if (!liquidEnough(volume, volume24hr)) return null;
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
          imageUrl: outcomeImage(logos, name),
          pin: true,
          tokenId: tokenList(moneyline)[index],
          marketTicker: moneyline.conditionId,
        };
      }),
    };
  }

  const titled = markets.filter((market) => {
    const name = namedOutcome(market);
    return Boolean(name) && !placeholderName(name) && asList(market.outcomePrices).length > 0;
  });
  if (titled.length >= 3) {
    const ranked = titled
      .map((market) => ({ market, yes: Number(asList(market.outcomePrices)[0]), name: namedOutcome(market) }))
      .filter((row) => Number.isFinite(row.yes) && row.yes > 0.02 && row.yes < 0.98)
      .sort((a, b) => b.yes - a.yes)
      .slice(0, 6);
    if (ranked.length < 2) return null;
    const prices = ranked.map((row) => tenths(row.yes));
    return {
      id,
      slug: id,
      title: /champion|winner/i.test(event.title) ? "2026/2027 UEFA Champions League winner" : event.title,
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
        const name = row.name;
        const known = lookup(logos, name);
        return {
          id: `${id}-${index}`,
          name,
          shortName: known?.badge || badgeOf(name),
          priceTenths: prices[index] ?? 1,
          color: known?.color || COLORS[index % COLORS.length],
          badge: known?.badge || badgeOf(name),
          imageUrl: outcomeImage(logos, name, safeLogo(row.market.icon)),
          pin: index < 4,
          tokenId: tokenList(row.market)[0],
          marketTicker: row.market.conditionId,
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
      marketTicker: market.conditionId,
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
  series_ticker?: string;
  title?: string;
  sub_title?: string;
  category?: string;
  mutually_exclusive?: boolean;
  image_url?: string;
  markets?: KalshiMarket[];
};

function kalshiQuestion(
  event: KalshiEvent,
  category: string,
  subcategory: string,
  logos: Map<string, Logo>,
  seriesTicker: string,
): RemoteQuestion | null {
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
  if (!chosen[0].market.close_time || !stillOpen(chosen[0].market.close_time)) return null;
  const kalshiVolume = chosen.reduce((sum, row) => sum + Number(row.market.volume_fp || 0), 0);
  if (kalshiVolume < 100 && category !== "crypto") return null;
  const names = chosen.map((row) => row.market.yes_sub_title || row.market.title || "Yes");
  const binary = chosen.length === 1;
  const yes = tenths(chosen[0].yes);
  const prices = binary ? [yes, Math.max(1, 1000 - yes)] : balance(chosen.map((row) => tenths(row.yes)));
  const id = `ka-${slug(event.event_ticker)}`;
  const outcomes: RemoteOutcome[] = binary
    ? [
        { id: `${id}-yes`, name: "Yes", shortName: "Yes", priceTenths: prices[0], color: "#3dd68c", badge: "YES", imageUrl: outcomeImage(logos, names[0], /bitcoin|\bbtc\b/i.test(`${subcategory} ${names[0]} ${event.title ?? ""}`) ? "/brand/bitcoin.svg" : null), pin: true, marketTicker: chosen[0].market.ticker, seriesTicker },
        { id: `${id}-no`, name: "No", shortName: "No", priceTenths: prices[1] ?? Math.max(1, 1000 - prices[0]), color: "#ff7ab6", badge: "NO", imageUrl: null, pin: true, marketTicker: chosen[0].market.ticker, seriesTicker },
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
          imageUrl: outcomeImage(logos, name),
          pin: true,
          marketTicker: row.market.ticker,
          seriesTicker,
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
    volume: kalshiVolume,
    imageUrl:
      lookup(logos, subcategory)?.imageUrl ||
      safeLogo(event.image_url) ||
      outcomes.find((outcome) => outcome.imageUrl)?.imageUrl ||
      (/bitcoin|\bbtc\b/i.test(`${subcategory} ${event.title ?? ""}`) ? "/brand/bitcoin.svg" : null),
    source: "kalshi",
    externalId: event.event_ticker,
    featured: false,
    frequency: category === "crypto" ? "today" : "match",
    live: null,
    outcomes,
  };
}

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

export async function loadVenues(options: { books?: boolean; history?: boolean } = {}): Promise<RemoteQuestion[]> {
  const paint = options.books !== false;
  const history = options.history !== false;
  const logos = new Map<string, Logo>();
  const questions: RemoteQuestion[] = [];
  const seen = new Set<string>();
  seedLocalLogos(logos);
  await loadTeamLogos(logos).catch(() => undefined);
  await loadLeagueLogos(logos).catch(() => undefined);

  const { pmxtConfigured } = await import("./pmxt-bridge");
  if (pmxtConfigured()) {
    const { loadPmxtVenues } = await import("./pmxt-catalog");
    const fromPmxt = await loadPmxtVenues().catch(() => [] as RemoteQuestion[]);
    for (const question of fromPmxt) {
      if (seen.has(question.id)) continue;
      seen.add(question.id);
      questions.push(question);
    }
  }

  const poly = await Promise.allSettled(
    POLY_TAGS.map(async ([tag, category, subcategory]) => {
      const body = await getJson(
        `https://gamma-api.polymarket.com/events?closed=false&limit=4&tag_slug=${tag}&order=volume24hr&ascending=false`,
      );
      return { category, subcategory, events: Array.isArray(body) ? (body as PolyEvent[]) : [] };
    }),
  );
  for (const result of poly) {
    if (result.status !== "fulfilled") continue;
    for (const event of result.value.events) {
      const question = polymarketQuestion(event, result.value.category, result.value.subcategory, logos);
      if (!question || seen.has(question.id)) continue;
      if (/champions league winner/i.test(question.title) && question.subcategory !== "Champions League") continue;
      if (/champions league winner/i.test(question.title) && seen.has("ucl-winner")) continue;
      if (/champions league winner/i.test(question.title)) seen.add("ucl-winner");
      seen.add(question.id);
      questions.push(question);
    }
  }

  const kalshi = await Promise.allSettled(
    KALSHI_SERIES.map(async ([series, category, subcategory]) => {
      const body = (await getJson(
        `https://api.elections.kalshi.com/trade-api/v2/events?limit=3&status=open&with_nested_markets=true&series_ticker=${series}`,
      )) as { events?: KalshiEvent[] };
      return { category, subcategory, series, events: body.events ?? [] };
    }),
  );
  for (const result of kalshi) {
    if (result.status !== "fulfilled") continue;
    for (const event of result.value.events) {
      const question = kalshiQuestion(event, result.value.category, result.value.subcategory, logos, event.series_ticker || result.value.series);
      if (!question || seen.has(question.id)) continue;
      seen.add(question.id);
      questions.push(question);
    }
  }

  paintLogos(questions, logos);
  const ranked = questions
    .filter(
      (question) =>
        stillOpen(question.closesAt) &&
        question.outcomes.some((outcome) => outcome.priceTenths > 50 && outcome.priceTenths < 950),
    )
    .sort((a, b) => b.volume - a.volume)
    .slice(0, 40);
  questions.length = 0;
  questions.push(...ranked);
  for (const question of questions) question.exclusionKeys = parlayKeys(question);
  if (paint) await paintBooks(questions).catch(() => undefined);
  const featured =
    questions.find((question) => question.subcategory === "Champions League" && /champion|winner/i.test(question.title) && stillOpen(question.closesAt)) ??
    questions.find((question) => question.subcategory === "Champions League" && stillOpen(question.closesAt)) ??
    questions.find((question) => question.source === "polymarket" && question.kind === "futures" && stillOpen(question.closesAt)) ??
    questions.find((question) => question.source === "polymarket" && question.kind === "match" && stillOpen(question.closesAt) && question.outcomes.some((outcome) => outcome.tokenId)) ??
    questions.find((question) => question.kind === "match" && question.category === "sports" && stillOpen(question.closesAt) && question.outcomes.some((outcome) => outcome.imageUrl));
  if (featured) featured.featured = true;
  if (!history) return questions;
  const historyTargets = questions.flatMap((question) => question.outcomes.slice(0, 2)).slice(0, 16);
  for (let index = 0; index < historyTargets.length; index += 4) {
    await Promise.all(
      historyTargets.slice(index, index + 4).map(async (outcome) => {
        const tokenId = outcome.tokenId;
        if (tokenId) {
          outcome.history = await loadHistoryBackfill(tokenId).catch(() => loadHistory(tokenId, "1d").catch(() => []));
          return;
        }
        if (outcome.marketTicker && outcome.seriesTicker) {
          const hour = await loadKalshiHistory(outcome.seriesTicker, outcome.marketTicker, 60).catch(() => []);
          const minute = await loadKalshiHistory(outcome.seriesTicker, outcome.marketTicker, 1).catch(() => []);
          const map = new Map<number, number>();
          for (const point of [...hour, ...minute]) map.set(Date.parse(point.ts), point.priceTenths);
          outcome.history = [...map.entries()]
            .sort((left, right) => left[0] - right[0])
            .map(([ts, priceTenths]) => ({ ts: new Date(ts).toISOString(), priceTenths }));
        }
      }),
    );
  }
  return questions;
}

function paintLogos(questions: RemoteQuestion[], logos: Map<string, Logo>) {
  for (const question of questions) {
    const league = lookup(logos, question.subcategory);
    if (!question.imageUrl) question.imageUrl = league?.imageUrl ?? question.outcomes.find((outcome) => outcome.imageUrl)?.imageUrl ?? null;
    for (const outcome of question.outcomes) {
      const known = lookup(logos, outcome.name);
      if (!known) continue;
      if (!outcome.imageUrl) outcome.imageUrl = known.imageUrl;
      outcome.badge = known.badge;
      outcome.shortName = known.badge;
      if (known.color) outcome.color = known.color;
      const clean = outcome.name.trim().toLowerCase();
      if (known.name && known.name.toLowerCase().startsWith(clean) && known.name.length > outcome.name.length) {
        outcome.name = known.name;
      }
    }
    if (question.kind === "match" && question.outcomes.length >= 2) {
      question.title = `${question.outcomes[0].name} vs ${question.outcomes[1].name}`;
    }
  }
}
