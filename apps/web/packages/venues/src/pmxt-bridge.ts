export type PmxtHistoryRange = "1h" | "6h" | "1d" | "1w" | "max";

type PmxtModule = typeof import("pmxtjs");
type ExchangeClient = InstanceType<PmxtModule["Polymarket"]> | InstanceType<PmxtModule["Kalshi"]>;

let pmxtModule: PmxtModule | null = null;
let polyExchange: ExchangeClient | null = null;
let kalshiExchange: ExchangeClient | null = null;

async function loadPmxt() {
  if (!pmxtModule) pmxtModule = await import("pmxtjs");
  return pmxtModule;
}

export function pmxtConfigured() {
  return Boolean(process.env.PMXT_API_KEY || process.env.PMXT_API_URL || process.env.BAGWORK_USE_PMXT === "1");
}

function clientOptions() {
  const apiKey = process.env.PMXT_API_KEY;
  const baseUrl = process.env.PMXT_API_URL;
  return {
    ...(apiKey ? { apiKey } : {}),
    ...(baseUrl ? { baseUrl } : {}),
  };
}

export async function polymarketClient() {
  const pmxt = await loadPmxt();
  if (!polyExchange) polyExchange = new pmxt.Polymarket(clientOptions());
  return polyExchange;
}

export async function kalshiClient() {
  const pmxt = await loadPmxt();
  if (!kalshiExchange) kalshiExchange = new pmxt.Kalshi(clientOptions());
  return kalshiExchange;
}

function tenths(probability: number) {
  if (!Number.isFinite(probability)) return 500;
  const p = probability > 1 ? probability / 100 : probability;
  return Math.max(1, Math.min(999, Math.round(p * 1000)));
}

function levelsFromBook(bids: { price: number; size: number }[], asks: { price: number; size: number }[]) {
  const toLevels = (rows: { price: number; size: number }[], desc: boolean) =>
    rows
      .map((row) => ({
        price: tenths(row.price),
        qty: Math.round((row.size || 0) * 1_000_000),
      }))
      .filter((row) => row.price >= 1 && row.price <= 999 && row.qty > 0)
      .sort((a, b) => (desc ? b.price - a.price : a.price - b.price));
  const bidLevels = toLevels(bids ?? [], true);
  const askLevels = toLevels(asks ?? [], false);
  const bestBid = bidLevels[0]?.price;
  const bestAsk = askLevels[0]?.price;
  const mid = bestBid && bestAsk ? Math.round((bestBid + bestAsk) / 2) : (bestAsk ?? bestBid ?? null);
  return {
    bids: bidLevels.slice(0, 12),
    asks: askLevels.slice(0, 12),
    mid: mid && mid >= 1 && mid <= 999 ? mid : null,
  };
}

function firstBook<T extends { bids?: { price: number; size: number }[]; asks?: { price: number; size: number }[] }>(book: T | T[]) {
  return Array.isArray(book) ? book[0] : book;
}

export async function pmxtPolymarketBook(tokenId: string) {
  const book = firstBook(await (await polymarketClient()).fetchOrderBook(tokenId));
  return levelsFromBook(book?.bids ?? [], book?.asks ?? []);
}

export async function pmxtKalshiBook(ticker: string) {
  const book = firstBook(await (await kalshiClient()).fetchOrderBook(ticker));
  return levelsFromBook(book?.bids ?? [], book?.asks ?? []);
}

const OHLCV_RANGE: Record<PmxtHistoryRange, { resolution: "1m" | "5m" | "1h" | "1d"; ms: number }> = {
  "1h": { resolution: "1m", ms: 3_600_000 },
  "6h": { resolution: "5m", ms: 6 * 3_600_000 },
  "1d": { resolution: "5m", ms: 86_400_000 },
  "1w": { resolution: "1h", ms: 7 * 86_400_000 },
  max: { resolution: "1d", ms: 365 * 86_400_000 },
};

export async function pmxtHistory(outcomeId: string, venue: "polymarket" | "kalshi", range: PmxtHistoryRange = "1d") {
  const client = venue === "kalshi" ? await kalshiClient() : await polymarketClient();
  const { resolution, ms } = OHLCV_RANGE[range];
  const end = new Date();
  const start = new Date(Date.now() - ms);
  const candles = await client.fetchOHLCV(outcomeId, { resolution, start, end });
  return candles.map((candle) => ({
    ts: new Date(candle.timestamp).toISOString(),
    priceTenths: tenths(candle.close),
  }));
}

export async function pmxtHistoryBackfill(outcomeId: string, venue: "polymarket" | "kalshi") {
  const [week, day] = await Promise.all([
    pmxtHistory(outcomeId, venue, "max").catch(() => []),
    pmxtHistory(outcomeId, venue, "1d").catch(() => []),
  ]);
  const map = new Map<number, number>();
  for (const point of [...week, ...day]) map.set(Date.parse(point.ts), point.priceTenths);
  return [...map.entries()]
    .sort((left, right) => left[0] - right[0])
    .map(([ts, priceTenths]) => ({ ts: new Date(ts).toISOString(), priceTenths }));
}

export type VenueResult = "win" | "lose" | "void" | "open";

export async function pmxtResolveLeg(input: {
  venue?: string;
  marketTicker?: string;
  side?: "yes" | "no";
}): Promise<VenueResult> {
  const side = input.side === "no" ? "no" : "yes";
  const venue = input.venue === "kalshi" ? "kalshi" : "polymarket";
  if (!input.marketTicker) return "open";
  const client = venue === "kalshi" ? await kalshiClient() : await polymarketClient();
  const markets = await client.fetchMarkets({ limit: 5, query: input.marketTicker }).catch(() => []);
  const market =
    markets.find((row) => row.contractAddress === input.marketTicker || row.marketId === input.marketTicker) ??
    markets[0];
  if (!market) return "open";
  const status = String(market.status ?? "").toLowerCase();
  if (!status.includes("close") && !status.includes("settle") && status !== "finalized") return "open";
  const yesPrice = market.yes?.price ?? market.outcomes[0]?.price;
  if (yesPrice == null || !Number.isFinite(yesPrice)) return "open";
  const yes = yesPrice > 1 ? yesPrice / 100 : yesPrice;
  if (yes >= 0.99) return side === "yes" ? "win" : "lose";
  if (yes <= 0.01) return side === "yes" ? "lose" : "win";
  return "void";
}