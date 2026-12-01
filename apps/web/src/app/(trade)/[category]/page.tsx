import { notFound } from "next/navigation";
import { CryptoCard, groupLadders, HomeBoard, LadderCard } from "@/components/trade/board";
import { Filters } from "@/components/trade/board";
import { getCandles, leaderboard, listQuestions } from "@/lib/db";

export const dynamic = "force-dynamic";

const allowed = new Set(["sports", "esports", "crypto", "economics", "finance"]);

const titles: Record<string, string> = {
  sports: "Sports",
  esports: "Esports",
  crypto: "Crypto",
  economics: "Economics",
  finance: "Finance",
};

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ category: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { category } = await params;
  if (!allowed.has(category)) notFound();
  const query = await searchParams;
  let questions: Awaited<ReturnType<typeof listQuestions>> = [];
  try {
    questions = await listQuestions({
      category,
      q: query.q,
      rewards: query.rewards === "1",
      closing: query.closing,
      sort: query.sort,
      frequency: query.frequency,
    });
  } catch {
    questions = [];
  }

  if (category === "crypto") {
    const { groups, rest } = groupLadders(questions);
    return (
      <div className="mx-auto max-w-[1240px] px-4 py-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-3xl font-semibold">Crypto</h1>
          <Filters base="/crypto" query={query} />
        </div>
        <div className="mt-4 flex gap-2 text-sm text-[#9a9aa6]">
          {["All", "Bitcoin", "Ethereum", "Solana"].map((item) => (
            <span key={item} className="rounded-full bg-white/5 px-3 py-1">{item}</span>
          ))}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {rest.map((question) => (
            <CryptoCard key={question.id} question={question} />
          ))}
          {groups.map(([id, rows]) => (
            <LadderCard key={id} title={rows[0]?.meta?.groupTitle ?? id} spot={rows[0]?.meta?.groupSpot} rows={rows} />
          ))}
        </div>
        {questions.length === 0 ? <p className="mt-10 text-center">No crypto markets match those filters.</p> : null}
      </div>
    );
  }

  const leaders = await leaderboard().catch(() => []);
  const featured = category === "sports" ? questions.find((question) => question.featured) : undefined;
  const candles = featured ? await getCandles(featured.outcomes.map((outcome) => outcome.id)).catch(() => []) : [];
  return (
    <HomeBoard
      questions={featured ? questions : questions.map((question) => ({ ...question, featured: false }))}
      candles={candles}
      leaders={leaders}
      hot={null}
      base={`/${category}`}
      query={query}
      heading={titles[category]}
      empty={category === "esports" ? "That's every Esports market" : undefined}
    />
  );
}

