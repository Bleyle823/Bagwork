import { getCandles, listQuestions } from "@/lib/db";
import { safeLogo } from "@/lib/logos";

export type FeaturedCard = {
  slug: string;
  title: string;
  source: string;
  imageUrl: string | null;
  label: string;
  value: number;
  tag: string;
  spark: number[];
};

export async function featuredCards(limit = 8): Promise<FeaturedCard[]> {
  const questions = (await listQuestions().catch(() => [])).slice(0, limit);
  const picks = questions.map((question) => {
    const outcome = [...question.outcomes].sort((left, right) => Math.abs(left.priceTenths - 500) - Math.abs(right.priceTenths - 500))[0];
    return { question, outcome };
  });
  const sparkIds = picks.flatMap((row) => (row.outcome ? [row.outcome.id] : []));
  const candles = sparkIds.length ? await getCandles(sparkIds, "1h").catch(() => []) : [];
  return picks.map(({ question, outcome }) => {
    const spark = downsample(
      candles.filter((point) => point.outcomeId === outcome?.id).map((point) => point.priceTenths),
      24,
    );
    return {
      slug: question.slug,
      title: question.title,
      source: question.source,
      imageUrl: safeLogo(question.imageUrl ?? outcome?.imageUrl ?? null),
      label: outcome?.name ?? question.subcategory,
      value: outcome ? Math.round(outcome.priceTenths / 10) : 0,
      tag: question.source === "kalshi" ? "Kalshi" : "Polymarket",
      spark,
    };
  });
}

function downsample(points: number[], size: number) {
  if (points.length <= size) return points;
  const step = (points.length - 1) / (size - 1);
  return Array.from({ length: size }, (_, index) => points[Math.round(index * step)] ?? points[points.length - 1]);
}
