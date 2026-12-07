import { NextResponse } from "next/server";
import { getBookSnapshots, getCandles, getQuestion, getVenueTape, saveCandles } from "@/lib/db";
import type { CandlePoint } from "@/lib/types";
import { venueOnlyBook } from "@/lib/venue-book";
import { colorSeries, loadOutcomeHistory, type HistoryRange } from "@bagwork/venues";

export const dynamic = "force-dynamic";

const RANGES = new Set(["1h", "6h", "1d", "1w", "all"]);

type VenueMeta = {
  venue?: string;
  marketTicker?: string | null;
  tokenId?: string | null;
  seriesTicker?: string | null;
  bids?: { price: number; qty: number }[];
  asks?: { price: number; qty: number }[];
};

function historyRange(range: string): HistoryRange {
  if (range === "all") return "max";
  if (range === "1h" || range === "6h" || range === "1d" || range === "1w") return range;
  return "1d";
}

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const range = new URL(request.url).searchParams.get("range") ?? "1d";
  const question = await getQuestion(slug).catch(() => null);
  if (!question) return NextResponse.json({ error: "not found" }, { status: 404 });
  const ids = question.outcomes.map((outcome) => outcome.id);
  const [candles, snapshots, venueTape] = await Promise.all([
    getCandles(ids, RANGES.has(range) ? range : "1d"),
    getBookSnapshots(ids),
    getVenueTape(ids, 24),
  ]);
  const listed = question.outcomes.filter(
    (outcome) => !/^(other|field|draw|team [a-z0-9]+)$/i.test(outcome.name) && !/\b(other|another) team\b/i.test(outcome.name),
  );
  const venues = (question.meta?.venues ?? {}) as Record<string, VenueMeta>;
  const byOutcome = new Map<string, CandlePoint[]>();
  for (const point of candles) {
    const list = byOutcome.get(point.outcomeId) ?? [];
    list.push(point);
    byOutcome.set(point.outcomeId, list);
  }

  const chartOutcomes = listed.slice(0, 4);
  await Promise.all(
    chartOutcomes.map(async (outcome) => {
      const existing = byOutcome.get(outcome.id) ?? [];
      if (existing.length >= 2) return;
      const meta = venues[outcome.id] ?? {};
      const tokenId = meta.tokenId || snapshots[outcome.id]?.tokenId || null;
      const points = await loadOutcomeHistory({
        source: question.source,
        tokenId,
        marketTicker: meta.marketTicker || tokenId,
        seriesTicker: meta.seriesTicker,
        range: historyRange(range),
      }).catch(() => []);
      if (!points.length) return;
      const next = points.map((point) => ({ outcomeId: outcome.id, ts: point.ts, priceTenths: point.priceTenths }));
      byOutcome.set(outcome.id, next);
      await saveCandles(next).catch(() => undefined);
    }),
  );

  const series = colorSeries(
    chartOutcomes.map((outcome) => ({
      name: outcome.name,
      color: outcome.color,
      live: snapshots[outcome.id]?.mid ?? outcome.priceTenths,
      points: downsamplePoints(
        (byOutcome.get(outcome.id) ?? []).map((point) => ({ ts: point.ts, priceTenths: point.priceTenths })),
        120,
      ),
    })),
  );
  const books = Object.fromEntries(
    question.outcomes.map((outcome) => [outcome.id, venueOnlyBook(snapshots[outcome.id], venues[outcome.id])]),
  );
  const tape = venueTape.slice(0, 12);
  const mids = Object.fromEntries(question.outcomes.map((outcome) => [outcome.id, snapshots[outcome.id]?.mid ?? outcome.priceTenths]));
  return NextResponse.json({
    slug: question.slug,
    range: RANGES.has(range) ? range : "1d",
    series,
    books,
    tape,
    mids,
    volumeMicro: question.volumeMicro,
    updatedAt: new Date().toISOString(),
  });
}

function downsamplePoints<T>(points: T[], size: number) {
  if (points.length <= size) return points;
  const step = (points.length - 1) / (size - 1);
  return Array.from({ length: size }, (_, index) => points[Math.round(index * step)] ?? points[points.length - 1]);
}
