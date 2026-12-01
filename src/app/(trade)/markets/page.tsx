import { HomeBoard } from "@/components/trade/board";
import { previewCombo, getCandles, leaderboard, listQuestions } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function MarketsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  const questions = await listQuestions({
    q: query.q,
    rewards: query.rewards === "1",
    closing: query.closing,
    sort: query.sort,
    frequency: query.frequency,
  });
  const featured = questions.find((question) => question.featured);
  const candles = featured ? await getCandles(featured.outcomes.map((outcome) => outcome.id)) : [];
  const leaders = await leaderboard();
  let hot: { multiplier: number; legs: { title: string; name: string }[] } | null = null;
  try {
    const quote = await previewCombo(["lakers-yes", "sas-yes", "bayern"], 10);
    hot = { multiplier: quote.quotes[0].multiplier, legs: quote.legs.map((leg) => ({ title: leg.title, name: leg.name })) };
  } catch {
    hot = null;
  }
  return <HomeBoard questions={questions} candles={candles} leaders={leaders} hot={hot} base="/markets" query={query} />;
}
