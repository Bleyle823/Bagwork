"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChanceChart, ChartLoading } from "./chart";
import { OrderBook } from "./order-book";
import { formatVol } from "@/lib/money";
import { When } from "./bits";
import type { ChartInput } from "@/lib/odds";
import type { LiveView } from "@/lib/types";

type Series = { id?: string; color: string; name: string; points: ChartInput[]; live?: number };

function seriesReady(rows: Series[]) {
  return rows.some((row) => row.points.length > 1);
}

const SKELETON_MS = 480;

function openAfterSkeleton(started: number, cancelled: () => boolean, open: () => void) {
  let opened = false;
  let timer = 0;
  return {
    open() {
      if (opened) return;
      opened = true;
      timer = window.setTimeout(() => {
        if (!cancelled()) open();
      }, Math.max(0, SKELETON_MS - (performance.now() - started)));
    },
    clear() {
      window.clearTimeout(timer);
    },
  };
}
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
  const [chartReady, setChartReady] = useState(false);
  const [bookState, setBookState] = useState(books);
  const [tape, setTape] = useState(fills);
  const [liveOutcomes, setLiveOutcomes] = useState(outcomes);
  const seeded = useRef(series);
  seeded.current = series;

  useEffect(() => {
    let cancelled = false;
    const started = performance.now();
    const gate = openAfterSkeleton(started, () => cancelled, () => setChartReady(true));
    setChartReady(false);
    async function tick(reveal: boolean) {
      const response = await fetch(`/api/v1/markets/${encodeURIComponent(slug)}/live?range=${range}`, { cache: "no-store" });
      if (!response.ok) {
        if (reveal && seriesReady(seeded.current)) {
          setChart(seeded.current);
          gate.open();
        }
        return;
      }
      const body = (await response.json()) as {
        series: Series[];
        books: Record<string, { bids: Level[]; asks: Level[] }>;
        tape: Fill[];
        mids: Record<string, number>;
      };
      if (cancelled) return;
      if (seriesReady(body.series)) {
        setChart(body.series);
        gate.open();
      } else if (reveal && seriesReady(seeded.current)) {
        setChart(seeded.current);
        gate.open();
      }
      setBookState(body.books);
      setTape(body.tape);
      setLiveOutcomes((current) => current.map((outcome) => ({ ...outcome, priceTenths: body.mids[outcome.id] ?? outcome.priceTenths })));
    }
    tick(true).catch(() => {
      if (!cancelled && seriesReady(seeded.current)) {
        setChart(seeded.current);
        gate.open();
      }
    });
    const id = setInterval(() => tick(false).catch(() => undefined), 3_000);
    return () => {
      cancelled = true;
      clearInterval(id);
      gate.clear();
    };
  }, [slug, range]);

  return (
    <>
      <div className="mt-4 h-[300px]">
        {chartReady ? <ChanceChart key={`${slug}-${range}`} series={chart} height={280} /> : <ChartLoading height={280} />}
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
  const height = compact ? 250 : 280;
  const [chart, setChart] = useState(series);
  const [ready, setReady] = useState(false);
  const seeded = useRef(series);
  seeded.current = series;
  useEffect(() => {
    let cancelled = false;
    const started = performance.now();
    const gate = openAfterSkeleton(started, () => cancelled, () => setReady(true));
    setReady(false);
    async function tick(reveal: boolean) {
      const response = await fetch(`/api/v1/markets/${encodeURIComponent(slug)}/live?range=1d`, { cache: "no-store" });
      if (!response.ok) {
        if (reveal && seriesReady(seeded.current)) {
          setChart(seeded.current);
          gate.open();
        }
        return;
      }
      const body = (await response.json()) as { series: Series[] };
      if (cancelled) return;
      if (seriesReady(body.series)) {
        setChart(body.series);
        gate.open();
      } else if (reveal && seriesReady(seeded.current)) {
        setChart(seeded.current);
        gate.open();
      }
    }
    const id = setInterval(() => tick(false).catch(() => undefined), 3_000);
    tick(true).catch(() => {
      if (!cancelled && seriesReady(seeded.current)) {
        setChart(seeded.current);
        gate.open();
      }
    });
    return () => {
      cancelled = true;
      clearInterval(id);
      gate.clear();
    };
  }, [slug]);
  if (!ready) return <ChartLoading height={height} compact={compact} />;
  return <ChanceChart key={slug} series={chart} height={height} compact={compact} />;
}
