import Link from "next/link";
import { ChanceChart } from "./chart";
import { Crest, Countdown, When } from "./bits";
import { formatPct, formatUsd, formatVol } from "@/lib/money";
import { PRIZE_ENDS_AT, PRIZE_POOL_MICRO } from "@/lib/catalog";
import type { CandlePoint, QuestionView } from "@/lib/types";

function cardOutcomes(question: QuestionView) {
  const pinned = question.outcomes.filter((outcome) => outcome.pin);
  const rows = (pinned.length ? pinned : question.outcomes.filter((outcome) => outcome.name !== "Draw")).slice(0, question.kind === "futures" && !pinned.length ? 4 : 2);
  return rows;
}

export function MarketCard({ question }: { question: QuestionView }) {
  const rows = cardOutcomes(question);
  return (
    <Link href={`/markets/${question.slug}`} className="block rounded-2xl border border-white/5 bg-[#1a1a1e] p-4 hover:border-white/15">
      <div className="mb-3 flex gap-2">
        <Crest badge={question.subcategory.slice(0, 3).toUpperCase()} color="#2a2a30" image={question.imageUrl} />
        <h3 className="text-sm font-medium leading-5">{question.title}</h3>
      </div>
      <div className="space-y-2">
        {rows.map((outcome) => (
          <div key={outcome.id} className="relative h-9 overflow-hidden rounded-lg bg-white/5">
            <div className="absolute inset-y-0 left-0" style={{ width: `${Math.min(100, outcome.priceTenths / 10)}%`, background: `${outcome.color}66` }} />
            <div className="relative flex h-full items-center justify-between px-2 text-sm">
              <span className="flex items-center gap-2">
                <Crest badge={outcome.badge} color={outcome.color} image={outcome.imageUrl} />
                {outcome.name}
              </span>
              <span className="rounded-full bg-black/30 px-2 py-0.5 text-xs">{formatPct(outcome.priceTenths)}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between text-xs text-[#9a9aa6]">
        <span>{formatVol(question.volumeMicro)} Vol.</span>
        <When iso={question.closesAt} status={question.status} live={question.live} />
      </div>
    </Link>
  );
}

export function CryptoCard({ question }: { question: QuestionView }) {
  const yes = question.outcomes.find((outcome) => /yes|up|above|in/i.test(outcome.name)) ?? question.outcomes[0];
  const no = question.outcomes.find((outcome) => outcome.id !== yes.id) ?? question.outcomes[1];
  return (
    <Link href={`/markets/${question.slug}`} className="block rounded-2xl border border-white/5 bg-[#1a1a1e] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex gap-2">
          <Crest badge={yes.badge} color={yes.color} image={yes.imageUrl || question.imageUrl} />
          <div>
            <h3 className="text-sm font-medium">{question.title}</h3>
            <p className="text-xs text-[#3dd68c]">{formatPct(yes.priceTenths)} chance</p>
          </div>
        </div>
        {question.meta?.spot ? <span className="text-xs text-[#9a9aa6]">{question.meta.spot}</span> : null}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
        <span className="rounded-xl bg-white/10 px-3 py-2">{yes.name} {(yes.priceTenths / 10).toFixed(1)}c</span>
        <span className="rounded-xl bg-[#3a2428] px-3 py-2 text-[#ffb4bc]">{no?.name} {no ? (no.priceTenths / 10).toFixed(1) : "—"}c</span>
      </div>
      <div className="mt-3 flex justify-between text-xs text-[#9a9aa6]">
        <span>{formatVol(question.volumeMicro)} Vol.</span>
        <When iso={question.closesAt} status={question.status} live={question.live} />
      </div>
    </Link>
  );
}

export function LadderCard({ title, spot, rows }: { title: string; spot?: string; rows: QuestionView[] }) {
  return (
    <div className="rounded-2xl border border-white/5 bg-[#1a1a1e] p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-medium">{title}</h3>
        {spot ? <span className="text-xs text-[#9a9aa6]">{spot}</span> : null}
      </div>
      <div className="space-y-2">
        {rows.map((row) => {
          const yes = row.outcomes[0];
          return (
            <Link key={row.id} href={`/markets/${row.slug}`} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-sm">
              <span>{row.meta?.direction === "down" ? "↓" : "↑"} {row.title}</span>
              <span>{formatPct(yes.priceTenths)}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function Filters({ base, query }: { base: string; query: Record<string, string | undefined> }) {
  const href = (patch: Record<string, string | undefined>) => {
    const next = { ...query, ...patch };
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value);
    }
    const text = params.toString();
    return text ? `${base}?${text}` : base;
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Link href={href({ rewards: query.rewards === "1" ? undefined : "1" })} className={`rounded-full px-3 py-1.5 ${query.rewards === "1" ? "bg-white text-black" : "bg-[#222228]"}`}>
        Rewards
      </Link>
      <Link href={href({ frequency: query.frequency === "15m" ? undefined : "15m" })} className="rounded-full bg-[#222228] px-3 py-1.5">
        {query.frequency === "15m" ? "15 min" : "Any frequency"}
      </Link>
      <Link href={href({ closing: query.closing === "today" ? "week" : query.closing === "week" ? undefined : "today" })} className="rounded-full bg-[#222228] px-3 py-1.5">
        {query.closing === "today" ? "Today" : query.closing === "week" ? "This week" : "Any closing time"}
      </Link>
      <Link href={href({ sort: query.sort === "closing" ? "volume" : "closing" })} className="rounded-full bg-[#222228] px-3 py-1.5">
        {query.sort === "closing" ? "Closing soon" : "Default order"}
      </Link>
    </div>
  );
}

export function HomeBoard({
  questions,
  candles,
  leaders,
  hot,
  base,
  query,
  heading = "All Markets",
  empty,
}: {
  questions: QuestionView[];
  candles: CandlePoint[];
  leaders: { name: string; pnlMicro: number }[];
  hot: { multiplier: number; legs: { title: string; name: string }[] } | null;
  base: string;
  query: Record<string, string | undefined>;
  heading?: string;
  empty?: string;
}) {
  const featured = questions.find((question) => question.featured);
  const series = featured
    ? featured.outcomes.filter((outcome) => outcome.name !== "Field").slice(0, 4).map((outcome) => ({
        name: outcome.name,
        color: outcome.color,
        live: outcome.priceTenths,
        points: candles
          .filter((point) => point.outcomeId === outcome.id)
          .map((point) => ({ ts: point.ts, priceTenths: point.priceTenths })),
      }))
    : [];
  const grid = questions.filter((question) => question.kind !== "threshold" || question.frequency === "15m");

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-6">
      {featured ? (
        <section className="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)_300px]">
          <div>
            <p className="text-sm text-[#9a9aa6]">{featured.subcategory}</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">{featured.title}</h1>
            <div className="mt-4 space-y-2">
              {featured.outcomes.filter((outcome) => outcome.name !== "Field").map((outcome) => (
                <Link key={outcome.id} href={`/markets/${featured.slug}`} className="relative block h-10 overflow-hidden rounded-lg bg-white/5">
                  <span className="absolute inset-y-0 left-0" style={{ width: `${outcome.priceTenths / 10}%`, background: `${outcome.color}55` }} />
                  <span className="relative flex h-full items-center justify-between px-2 text-sm">
                    <span className="flex items-center gap-2">
                      <Crest badge={outcome.badge} color={outcome.color} image={outcome.imageUrl} />
                      {outcome.name}
                    </span>
                    <span className="rounded-full bg-black/40 px-2">{formatPct(outcome.priceTenths)}</span>
                  </span>
                </Link>
              ))}
            </div>
            <p className="mt-3 text-xs text-[#8d8d98]">{formatVol(featured.volumeMicro)} Vol.</p>
          </div>
          <div className="min-h-[240px] rounded-2xl border border-white/5 bg-[#141418] p-3">
            <ChanceChart series={series} />
          </div>
          <aside className="space-y-3">
            <Link href="/social" className="block rounded-2xl border border-white/5 bg-[radial-gradient(circle_at_top,#ff7a3a_0%,#1a1a1e_55%)] p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm">🏆 Weekly Leaderboard</p>
                <span aria-hidden="true">›</span>
              </div>
              <p className="mt-3 text-2xl font-semibold text-[#ffb088]">{formatUsd(PRIZE_POOL_MICRO, 0)} prize pool</p>
              <p className="text-sm text-[#d7d7de]">
                <Countdown iso={PRIZE_ENDS_AT} />
              </p>
              <ol className="mt-4 space-y-1 text-sm">
                {leaders.slice(0, 5).map((leader, index) => (
                  <li key={leader.name} className="flex justify-between">
                    <span>
                      {index + 1}. {leader.name}
                    </span>
                    <span className="text-[#8ee0b0]">{formatUsd(leader.pnlMicro, 0)}</span>
                  </li>
                ))}
              </ol>
            </Link>
            {hot ? (
              <Link href="/combo?preset=hot" className="block rounded-2xl border border-white/5 bg-[#1a1a1e] p-4">
                <p className="text-xl font-semibold text-[#c4b6ff]">{hot.multiplier.toFixed(2)}x</p>
                <p className="text-xs text-[#9a9aa6]">Sports</p>
                <ul className="mt-3 space-y-1 text-sm">
                  {hot.legs.map((leg) => (
                    <li key={leg.title}>{leg.name === "Yes" || leg.name === "FC Bayern Munich" ? leg.title : leg.name}</li>
                  ))}
                </ul>
              </Link>
            ) : null}
          </aside>
        </section>
      ) : (
        <h1 className="text-3xl font-semibold">{heading}</h1>
      )}

      <div className={`flex flex-wrap items-end justify-between gap-3 ${featured ? "mt-8" : "mt-4"}`}>
        <h2 className="text-2xl font-semibold">{featured ? "All Markets" : ""}</h2>
        <Filters base={base} query={query} />
      </div>
      {grid.length === 0 ? (
        <p className="mt-10 text-center text-[#b7b7c2]">{empty ?? "No markets match those filters."}</p>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {grid.map((question) => (
            <MarketCard key={question.id} question={question} />
          ))}
        </div>
      )}
      {empty && grid.length > 0 ? <p className="mt-10 text-center text-lg">{empty}</p> : null}
    </div>
  );
}

export function groupLadders(questions: QuestionView[]) {
  const groups = new Map<string, QuestionView[]>();
  const rest: QuestionView[] = [];
  for (const question of questions) {
    const id = question.meta?.groupId;
    if (!id) {
      rest.push(question);
      continue;
    }
    groups.set(id, [...(groups.get(id) ?? []), question]);
  }
  return { groups: [...groups.entries()], rest };
}
