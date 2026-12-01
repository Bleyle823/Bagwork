import { HomeBoard } from "@/components/trade/board";
import { previewCombo, getCandles, leaderboard, listQuestions } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function MarketsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  let questions: Awaited<ReturnType<typeof listQuestions>> = [];
  let candles: Awaited<ReturnType<typeof getCandles>> = [];
  let leaders: Awaited<ReturnType<typeof leaderboard>> = [];
  let hot: { multiplier: number; legs: { title: string; name: string }[] } | null = null;
  try {
    questions = await listQuestions({
      q: query.q,
      rewards: query.rewards === "1",
      closing: query.closing,
      sort: query.sort,
      frequency: query.frequency,
    });
    const featured = questions.find((question) => question.featured);
    candles = featured ? await getCandles(featured.outcomes.map((outcome) => outcome.id)) : [];
    leaders = await leaderboard();
    const legIds = questions
      .map((question) => question.outcomes.find((outcome) => outcome.priceTenths > 80 && outcome.priceTenths < 920)?.id)
      .filter((id): id is string => Boolean(id))
      .slice(0, 3);
    if (legIds.length >= 2) {
      const quote = await previewCombo(legIds.map((outcomeId) => ({ outcomeId, side: "yes" as const })), 10);
      hot = { multiplier: quote.quotes[0].multiplier, legs: quote.legs.map((leg) => ({ title: leg.title, name: leg.name })) };
    }
  } catch {
    questions = [];
  }
  return <HomeBoard questions={questions} candles={candles} leaders={leaders} hot={hot} base="/markets" query={query} />;
}
