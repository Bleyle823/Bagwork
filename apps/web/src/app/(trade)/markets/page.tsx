import { HomeBoard } from "@/components/trade/board";
import { previewCombo, getCandles, leaderboard, listQuestions } from "@/lib/db";
import { comboConflict, slipFromQuestion } from "@/lib/parlay";

export const dynamic = "force-dynamic";

async function hotCombo(questions: Awaited<ReturnType<typeof listQuestions>>) {
  const sports = questions.filter(
    (question) =>
      question.category === "sports" &&
      (question.kind === "match" || question.kind === "futures") &&
      (!question.closesAt || Date.parse(question.closesAt) > Date.now()),
  );
  const matches = sports.filter((question) => question.kind === "match");
  const grouped = new Map<string, typeof sports>();
  for (const question of matches.length >= 3 ? matches : sports) {
    const list = grouped.get(question.subcategory) ?? [];
    list.push(question);
    grouped.set(question.subcategory, list);
  }
  const pack = [...grouped.values()].sort((a, b) => b.length - a.length)[0] ?? sports;
  const hotLegs: ReturnType<typeof slipFromQuestion>[] = [];
  for (const question of pack) {
    const outcome = question.outcomes.find(
      (item) =>
        item.priceTenths > 80 &&
        item.priceTenths < 920 &&
        !/^(other|field|draw|yes|no|team [a-z0-9]+)$/i.test(item.name) &&
        !/\b(other|another) team\b/i.test(item.name),
    );
    if (!outcome) continue;
    const leg = slipFromQuestion(question, outcome, "yes");
    if (comboConflict(hotLegs, leg)) continue;
    hotLegs.push(leg);
    if (hotLegs.length >= 3) break;
  }
  if (hotLegs.length < 2) return null;
  const quote = await previewCombo(
    hotLegs.map((leg) => ({ outcomeId: leg.outcomeId, side: "yes" as const })),
    10,
  );
  return { multiplier: quote.quotes[0].multiplier, legs: quote.legs.map((leg) => ({ title: leg.title, name: leg.name })) };
}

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
    const filter = {
      q: query.q,
      rewards: query.rewards === "1",
      closing: query.closing,
      sort: query.sort,
      frequency: query.frequency,
      venue: query.venue,
    };
    [questions, leaders] = await Promise.all([listQuestions(filter), leaderboard()]);
    const featured = questions.find((question) => question.featured);
    candles = featured ? await getCandles(featured.outcomes.map((outcome) => outcome.id)) : [];
    if (process.env.NODE_ENV !== "development") {
      hot = await Promise.race([hotCombo(questions).catch(() => null), new Promise<null>((resolve) => setTimeout(() => resolve(null), 2_500))]);
    }
  } catch (error) {
    console.error("bagwork markets", error instanceof Error ? error.message : error);
    questions = [];
  }
  return <HomeBoard questions={questions} candles={candles} leaders={leaders} hot={hot} base="/markets" query={query} now={Date.now()} />;
}