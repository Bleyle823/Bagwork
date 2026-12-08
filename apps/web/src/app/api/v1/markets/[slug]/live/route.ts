import { NextResponse } from "next/server";
import { getBookSnapshots, getCandles, getQuestion, getVenueTape } from "@/lib/db";
import { venueOnlyBook } from "@/lib/venue-book";

export const dynamic = "force-dynamic";

const RANGES = new Set(["1h", "6h", "1d", "1w", "all"]);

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
  const series = listed.slice(0, 4).map((outcome) => ({
    id: outcome.id,
    name: outcome.name,
    color: outcome.color,
    live: snapshots[outcome.id]?.mid ?? outcome.priceTenths,
    points: downsamplePoints(
      candles.filter((point) => point.outcomeId === outcome.id).map((point) => ({ ts: point.ts, priceTenths: point.priceTenths })),
      120,
    ),
  }));
  const venues = (question.meta?.venues ?? {}) as Record<string, { bids?: { price: number; qty: number }[]; asks?: { price: number; qty: number }[] }>;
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
