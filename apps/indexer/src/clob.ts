import type { Pool } from "pg";
import { insertVenueTrade, upsertBook, upsertCandle } from "./persist.js";

const WS_URL = "wss://ws-subscriptions-clob.polymarket.com/ws/market";

function tenths(probability: number) {
  if (!Number.isFinite(probability)) return 500;
  return Math.max(1, Math.min(999, Math.round(probability * 1000)));
}

function levels(rows: { price?: string; size?: string }[] | undefined) {
  return (rows ?? [])
    .map((row) => ({ price: tenths(Number(row.price)), qty: Math.round(Number(row.size || 0) * 1_000_000) }))
    .filter((row) => row.price >= 1 && row.price <= 999 && row.qty > 0);
}

export async function tokenMap(pool: Pool) {
  const result = await pool.query(`SELECT outcome_id, token_id FROM book_snapshots WHERE token_id IS NOT NULL AND venue = 'polymarket'`);
  return new Map(result.rows.map((row) => [row.token_id as string, row.outcome_id as string]));
}

export function startClobSocket(pool: Pool, tokens: () => string[]) {
  const WebSocketImpl = (globalThis as { WebSocket?: typeof WebSocket }).WebSocket;
  if (!WebSocketImpl) {
    console.error("bagwork indexer: WebSocket is not available in this Node");
    return;
  }
  let socket: WebSocket | null = null;
  let ping: ReturnType<typeof setInterval> | null = null;

  let map = new Map<string, string>();
  let mapAt = 0;
  async function tokensById() {
    if (Date.now() - mapAt < 15_000 && map.size > 0) return map;
    map = await tokenMap(pool);
    mapAt = Date.now();
    return map;
  }

  const handle = async (raw: string) => {
    if (raw === "PONG") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    const events = Array.isArray(parsed) ? parsed : [parsed];
    const map = await tokensById();
    for (const event of events as Record<string, unknown>[]) {
      const asset = String(event.asset_id ?? "");
      const outcomeId = map.get(asset);
      if (!outcomeId) continue;
      const type = String(event.event_type ?? "");
      if (type === "book") {
        const bids = levels(event.bids as { price?: string; size?: string }[]);
        const asks = levels(event.asks as { price?: string; size?: string }[]);
        const bestBid = bids.length ? Math.max(...bids.map((row) => row.price)) : undefined;
        const bestAsk = asks.length ? Math.min(...asks.map((row) => row.price)) : undefined;
        const mid = bestBid && bestAsk ? Math.round((bestBid + bestAsk) / 2) : (bestAsk ?? bestBid ?? null);
        await upsertBook(pool, { outcomeId, venue: "polymarket", tokenId: asset, bids, asks, mid });
        if (mid) await upsertCandle(pool, outcomeId, mid);
      }
      if (type === "last_trade_price") {
        const price = tenths(Number(event.price));
        const size = Math.round(Number(event.size || 0) * 1_000_000);
        const ts = new Date(Number(event.timestamp || Date.now()));
        const id = String(event.transaction_hash || `${asset}:${event.timestamp}:${event.price}`);
        await insertVenueTrade(pool, {
          id,
          outcomeId,
          venue: "polymarket",
          side: String(event.side || "").toLowerCase(),
          priceTenths: price,
          sizeMicro: size,
          ts,
        });
        await upsertCandle(pool, outcomeId, price, ts);
      }
      if (type === "price_change") {
        const changes = Array.isArray(event.price_changes) ? event.price_changes : [];
        for (const change of changes as { asset_id?: string; best_bid?: string; best_ask?: string }[]) {
          const id = map.get(String(change.asset_id ?? asset));
          if (!id) continue;
          const bid = tenths(Number(change.best_bid));
          const ask = tenths(Number(change.best_ask));
          const mid = bid && ask ? Math.round((bid + ask) / 2) : ask || bid;
          if (mid) await upsertCandle(pool, id, mid);
        }
      }
    }
  };

  const connect = () => {
    socket = new WebSocketImpl(WS_URL);
    socket.addEventListener("open", () => {
      const ids = tokens().slice(0, 80);
      if (ids.length === 0) return;
      socket?.send(JSON.stringify({ type: "market", assets_ids: ids }));
    });
    socket.addEventListener("message", (event) => {
      const data = typeof event.data === "string" ? event.data : "";
      handle(data).catch((error) => console.error("bagwork clob", error instanceof Error ? error.message : error));
    });
    socket.addEventListener("close", () => {
      setTimeout(connect, 2_000 + Math.random() * 2_000);
    });
    socket.addEventListener("error", () => socket?.close());
  };

  ping = setInterval(() => {
    if (socket?.readyState === 1) socket.send("PING");
  }, 10_000);
  connect();
  return () => {
    if (ping) clearInterval(ping);
    socket?.close();
  };
}
