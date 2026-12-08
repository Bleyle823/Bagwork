import Link from "next/link";
import { notFound } from "next/navigation";
import { CryptoCard, groupLadders, HomeBoard, LadderCard } from "@/components/trade/board";
import { Filters } from "@/components/trade/board";
import { getCandles, leaderboard, listLeagues, listQuestions } from "@/lib/db";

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
      subcategory: query.league,
      q: query.q,
      rewards: query.rewards === "1",
      closing: query.closing,
      sort: query.sort,
      frequency: query.frequency,
      venue: query.venue,
    });
  } catch {
    questions = [];
  }

  const leagues = await listLeagues(category).catch(() => []);

  if (category === "crypto") {
    const { groups, rest } = groupLadders(questions);
    return (
      <div className="mx-auto max-w-[1240px] px-4 py-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-3xl font-semibold">Crypto</h1>
          <Filters base="/crypto" query={query} />
        </div>
        <LeagueStrip category="crypto" active={query.league} leagues={leagues} venue={query.venue} />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {rest.map((question) => (
            <CryptoCard key={question.id} question={question} />
          ))}
          {groups.map(([id, rows]) => (
            <LadderCard key={id} title={rows[0]?.meta?.groupTitle ?? id} spot={rows[0]?.meta?.groupSpot} rows={rows} />
          ))}
        </div>
        {rest.length === 0 && groups.length === 0 ? <p className="mt-10 text-center">No crypto markets match those filters.</p> : null}
      </div>
    );
  }

  const leaders = await leaderboard().catch(() => []);
  const featured = category === "sports" ? questions.find((question) => question.featured) : undefined;
  const candles = featured ? await getCandles(featured.outcomes.map((outcome) => outcome.id)).catch(() => []) : [];
  return (
    <>
    {leagues.length > 0 ? <LeagueStrip category={category} active={query.league} leagues={leagues} venue={query.venue} /> : null}
    <HomeBoard
      questions={featured ? questions : questions.map((question) => ({ ...question, featured: false }))}
      candles={candles}
      leaders={leaders}
      hot={null}
      base={`/${category}`}
      query={query}
      heading={titles[category]}
      empty={category === "esports" ? "That's every Esports market" : undefined}
      now={Date.now()}
    />
    </>
  );
}

function LeagueStrip({
  category,
  active,
  leagues,
  venue,
}: {
  category: string;
  active?: string;
  leagues: string[];
  venue?: string;
}) {
  if (leagues.length === 0) return null;
  const href = (league?: string) => {
    const params = new URLSearchParams();
    if (league) params.set("league", league);
    if (venue) params.set("venue", venue);
    const text = params.toString();
    return text ? `/${category}?${text}` : `/${category}`;
  };
  return (
    <nav aria-label="Leagues" className="mx-auto flex max-w-[1240px] gap-2 overflow-x-auto px-4 pt-4 text-sm">
      <Link href={href()} className={`shrink-0 rounded-full px-3 py-1 ${active ? "bg-white/5 text-[#c8c8d0]" : "bg-white text-black"}`}>
        All
      </Link>
      {leagues.map((league) => (
        <Link
          key={league}
          href={href(league)}
          className={`shrink-0 rounded-full px-3 py-1 ${active === league ? "bg-white text-black" : "bg-white/5 text-[#c8c8d0]"}`}
        >
          {league}
        </Link>
      ))}
    </nav>
  );
}

