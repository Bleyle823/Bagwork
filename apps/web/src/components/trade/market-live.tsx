"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ChanceChart } from "./chart";
import { OrderBook } from "./order-book";
import { formatVol } from "@/lib/money";
import { When } from "./bits";
import type { ChartInput } from "@/lib/odds";
import type { LiveView } from "@/lib/types";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { useMarketRealtime } from "@/hooks/use-market-realtime";

type Series = { color: string; name: string; points: ChartInput[]; live?: number };
type Level = { price: number; qty: number };
type Fill = { id: string; outcomeId: string; takerName: string; side: string; notionalMicro: number; priceTenths: number };
type Outcome = { id: string; name: string; priceTenths: number; color: string; badge: string; imageUrl: string | null };

const RANGES = [
  { id: "1h", label: "1H" },
  { id: "6h", label: "6H" },
  { id: "1d", label: "1D" },
  { id: "1w", label: "1W" },
  { id: "all", label: "ALL" },
] as const;

function pointCount(items: Series[] | undefined) {
  return Math.max(0, ...(items ?? []).map((item) => item.points?.length ?? 0));
}

export function MarketLive({
  slug,
  series,
  outcomes,
  books,
  fills,
  volumeMicro,
  closesAt,
  status,
  live,
  children,
}: {
  slug: string;
  series: Series[];
  outcomes: Outcome[];
  books: Record<string, { bids: Level[]; asks: Level[] }>;
  fills: Fill[];
  volumeMicro: number;
  closesAt: string | null;
  status: string;
  live: LiveView | null;
  children?: ReactNode;
}) {
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>("1d");
  const [chart, setChart] = useState(series);
  const [bookState, setBookState] = useState(books);
  const [tape, setTape] = useState(fills);
  const [liveOutcomes, setLiveOutcomes] = useState(outcomes);
  const [loadingHistory, setLoadingHistory] = useState(pointCount(series) < 2);
  const [fetchingChart, setFetchingChart] = useState(true);
  const realtime = useMemo(() => Boolean(supabaseBrowser()), []);
  const outcomeIds = useMemo(() => outcomes.map((o) => o.id), [outcomes]);

  const onBooks = useCallback((patch: Record<string, { bids: Level[]; asks: Level[] }>, mids: Record<string, number>) => {
    setBookState((current) => ({ ...current, ...patch }));
    setLiveOutcomes((current) => current.map((outcome) => ({ ...outcome, priceTenths: mids[outcome.id] ?? outcome.priceTenths })));
  }, []);

  const onTapeInsert = useCallback(
    (row: { id: string; outcome_id: string; side: string | null; price_tenths: number; size_micro: number }) => {
      const fill: Fill = {
        id: row.id,
        outcomeId: row.outcome_id,
        takerName: "Venue",
        side: row.side ?? "buy",
        notionalMicro: row.size_micro,
        priceTenths: row.price_tenths,
      };
      setTape((current) => [fill, ...current.filter((item) => item.id !== fill.id)].slice(0, 12));
    },
    [],
  );

  useMarketRealtime(realtime ? outcomeIds : [], onBooks, onTapeInsert);

  useEffect(() => {
    setChart(series);
    setLoadingHistory(pointCount(series) < 2);
    setFetchingChart(true);
  }, [slug]);

  useEffect(() => {
    let cancelled = false;
    setFetchingChart(true);
    async function tick() {
      const response = await fetch(`/api/v1/markets/${encodeURIComponent(slug)}/live?range=${range}`, { cache: "no-store" });
      if (!response.ok) {
        if (!cancelled) setFetchingChart(false);
        return;
      }
      const body = (await response.json()) as {
        series: Series[];
        books: Record<string, { bids: Level[]; asks: Level[] }>;
        tape: Fill[];
        mids: Record<string, number>;
      };
      if (cancelled) return;
      const incoming = body.series ?? [];
      const incomingThin = pointCount(incoming) < 2;
      setChart((current) => {
        if (incomingThin && pointCount(current) >= 2) return current;
        return incoming.length ? incoming : current;
      });
      setFetchingChart(false);
      if (!incomingThin) setLoadingHistory(false);
      if (!realtime) {
        setBookState(body.books);
        setTape(body.tape);
        setLiveOutcomes((current) => current.map((outcome) => ({ ...outcome, priceTenths: body.mids[outcome.id] ?? outcome.priceTenths })));
      }
    }
    tick().catch(() => {
      if (!cancelled) setFetchingChart(false);
    });
    if (!realtime) {
      const id = setInterval(() => tick().catch(() => undefined), 3_000);
      return () => {
        cancelled = true;
        clearInterval(id);
      };
    }
    return () => {
      cancelled = true;
    };
  }, [slug, range, realtime]);

  return (
    <>
      <div className="relative mt-4 h-[300px]">
        <ChanceChart key={slug} series={chart} height={280} loading={fetchingChart || loadingHistory} />
      </div>
      <div className="mt-1 flex items-center justify-between text-xs text-[#8d8d98]">
        <span className="inline-flex items-center gap-2">
          <span className="inline-flex rounded-md bg-[#222228] p-0.5">
            {RANGES.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setRange(item.id)}
                className={`rounded px-2 py-1 ${range === item.id ? "bg-[#2f2f36] text-white" : "text-[#8d8d98]"}`}
              >
                {item.label}
              </button>
            ))}
          </span>
          <span>24h volume {formatVol(volumeMicro)}</span>
        </span>
        <When iso={closesAt} status={status} live={live} />
      </div>
      {children}
      <OrderBook outcomes={liveOutcomes} books={bookState} fills={tape} />
    </>
  );
}

export function LiveChanceChart({ slug, series, compact = false }: { slug: string; series: Series[]; compact?: boolean }) {
  const [chart, setChart] = useState(series);
  const [loading, setLoading] = useState(pointCount(series) < 2);
  useEffect(() => {
    setChart(series);
    setLoading(pointCount(series) < 2);
  }, [series]);
  useEffect(() => {
    let cancelled = false;
    async function tick() {
      const response = await fetch(`/api/v1/markets/${encodeURIComponent(slug)}/live?range=1d`, { cache: "no-store" });
      if (!response.ok) {
        if (!cancelled) setLoading(false);
        return;
      }
      const body = (await response.json()) as { series: Series[] };
      if (cancelled || !body.series?.length) return;
      const incomingThin = pointCount(body.series) < 2;
      setChart((current) => {
        if (incomingThin && pointCount(current) >= 2) return current;
        return body.series;
      });
      if (!incomingThin) setLoading(false);
    }
    const id = setInterval(() => tick().catch(() => undefined), 3_000);
    tick().catch(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [slug]);
  return <ChanceChart key={slug} series={chart} height={compact ? 250 : 280} compact={compact} loading={loading} />;
}