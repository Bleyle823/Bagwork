"use client";

import { useState } from "react";
import { Crest } from "./bits";
import { formatAsk, formatShares, formatUsd } from "@/lib/money";
import { stackBook } from "@/lib/odds";

type Level = { price: number; qty: number };
type Outcome = { id: string; name: string; priceTenths: number; color: string; badge: string; imageUrl: string | null };
type Fill = { id: string; outcomeId: string; takerName: string; side: string; notionalMicro: number; priceTenths: number };

export function OrderBook({
  outcomes,
  books,
  fills,
}: {
  outcomes: Outcome[];
  books: Record<string, { bids: Level[]; asks: Level[] }>;
  fills: Fill[];
}) {
  const [outcomeId, setOutcomeId] = useState(outcomes[0]?.id ?? "");
  const [tab, setTab] = useState<"Book" | "Trades" | "Graph">("Book");
  const outcome = outcomes.find((item) => item.id === outcomeId) ?? outcomes[0];
  if (!outcome) return null;
  const book = books[outcome.id] ?? { bids: [], asks: [] };
  const asks = stackBook(book.asks, "ask");
  const bids = stackBook(book.bids, "bid");
  const bestAsk = asks[0]?.price ?? outcome.priceTenths;
  const bestBid = bids[0]?.price ?? Math.max(1, outcome.priceTenths - 10);
  const spread = Math.max(0, bestAsk - bestBid);
  const tape = fills.filter((fill) => fill.outcomeId === outcome.id).slice(0, 12);
  const askRows = [...asks].reverse();

  return (
    <section className="mt-6" aria-label="Game lines">
      <h2 className="text-sm text-[#9a9aa6]">Game lines</h2>
      <div className="mt-2 space-y-2">
        {outcomes.map((item) => {
          const open = item.id === outcome.id;
          return (
            <div key={item.id} className="overflow-hidden rounded-2xl border border-white/5 bg-[#141418]">
              <button type="button" onClick={() => setOutcomeId(item.id)} className="flex w-full items-center gap-3 px-3 py-3 text-left" aria-expanded={open}>
                <Crest badge={item.badge} color={item.color} image={item.imageUrl} />
                <span className="flex-1 text-sm font-medium">{item.name}</span>
                <span className="text-sm">{Math.round(item.priceTenths / 10)}%</span>
                <span className="rounded-full bg-white/10 px-3 py-1 text-sm">{formatAsk(item.priceTenths)}</span>
              </button>
              {open ? (
                <div className="border-t border-white/5 px-3 pb-3">
                  <div className="flex items-center justify-between py-2 text-sm">
                    {(["Book", "Trades", "Graph"] as const).map((itemTab) => (
                      <button key={itemTab} type="button" onClick={() => setTab(itemTab)} className={tab === itemTab ? "border-b border-white text-white" : "text-[#8d8d98]"}>
                        {itemTab === "Book" ? "Order book" : itemTab}
                      </button>
                    ))}
                    <span className="text-xs text-[#8d8d98]">Auto</span>
                  </div>
                  {tab === "Trades" ? (
                    <ul className="text-sm">
                      {tape.length === 0 ? <li className="py-3 text-[#8d8d98]">No prints yet.</li> : null}
                      {tape.map((fill) => (
                        <li key={fill.id} className="flex justify-between py-1.5">
                          <span>{fill.takerName} {fill.side}</span>
                          <span>{formatUsd(fill.notionalMicro)} at {formatAsk(fill.priceTenths)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {tab === "Graph" ? <Depth asks={askRows} bids={bids} /> : null}
                  {tab === "Book" ? (
                    <div role="table" aria-label="Order book">
                      <div className="grid grid-cols-[1fr_72px_72px] px-1 pb-1 text-[11px] tracking-wide text-[#8d8d98]">
                        <span>PRICE</span>
                        <span className="text-right">SHARES</span>
                        <span className="text-right">TOTAL</span>
                      </div>
                      {askRows.map((row) => (
                        <BookRow key={`a-${row.price}`} row={row} tone="ask" />
                      ))}
                      <div className="flex items-center justify-between px-1 py-2 text-xs text-[#c8c8d0]">
                        <span>Last {formatAsk(outcome.priceTenths)}</span>
                        <span>Spread {(spread / 10).toFixed(1)}c</span>
                      </div>
                      {bids.map((row) => (
                        <BookRow key={`b-${row.price}`} row={row} tone="bid" />
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function BookRow({ row, tone }: { row: { price: number; qty: number; total: number; depth: number }; tone: "ask" | "bid" }) {
  const color = tone === "ask" ? "rgba(255,90,104,0.35)" : "rgba(46,180,120,0.35)";
  const text = tone === "ask" ? "text-[#ff8d97]" : "text-[#8ee0b0]";
  return (
    <div className="relative grid grid-cols-[1fr_72px_72px] px-1 py-1 text-sm">
      <span className="absolute inset-y-0 right-0" style={{ width: `${Math.round(row.depth * 100)}%`, background: color }} />
      <span className={`relative ${text}`}>{formatAsk(row.price)}</span>
      <span className="relative text-right">{formatShares(row.qty)}</span>
      <span className="relative text-right text-[#c8c8d0]">{formatUsd(row.total, 0)}</span>
    </div>
  );
}

function Depth({ asks, bids }: { asks: { total: number }[]; bids: { total: number }[] }) {
  const width = 320;
  const height = 120;
  const peak = Math.max(1, ...asks.map((row) => row.total), ...bids.map((row) => row.total));
  const line = (rows: { total: number }[], color: string) => {
    const d = rows
      .map((row, index) => {
        const x = (index * width) / Math.max(1, rows.length - 1);
        const y = height - (row.total / peak) * (height - 8);
        return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
    return <path d={d} fill="none" stroke={color} strokeWidth="2" />;
  };
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-32 w-full" role="img" aria-label="Depth">
      {line(asks, "#ff8d97")}
      {line(bids, "#8ee0b0")}
    </svg>
  );
}
