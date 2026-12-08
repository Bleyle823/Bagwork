import Link from "next/link";
import { notFound } from "next/navigation";
import { Crest, ShareButton } from "@/components/trade/bits";
import { MarketLive } from "@/components/trade/market-live";
import { Ticket } from "@/components/trade/ticket";
import { getBookSnapshots, getCandles, getQuestion, getVenueTape, watchMarket } from "@/lib/db";
import { venueOnlyBook } from "@/lib/venue-book";
import { readSession } from "@/lib/session";
import { formatAsk, formatPct, formatUsd, formatVol } from "@/lib/money";
import { OddsText } from "@/components/trade/odds-pref";
import { localCrest } from "@/lib/logos";

export const dynamic = "force-dynamic";

export default async function MarketPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const question = await getQuestion(slug).catch(() => null);
  if (!question) notFound();
  const ids = question.outcomes.map((outcome) => outcome.id);
  const [candles, session, snapshots, venueTape] = await Promise.all([
    getCandles(ids, "1d").catch(() => []),
    readSession().catch(() => null),
    getBookSnapshots(ids).catch(
      (): Record<string, { bids: { price: number; qty: number }[]; asks: { price: number; qty: number }[]; mid: number | null }> => ({}),
    ),
    getVenueTape(ids, 24).catch(() => []),
    watchMarket(question.slug).catch(() => undefined),
  ]);
  const listedOutcomes = question.outcomes.filter(
    (outcome) => !/^(other|field|draw|team [a-z0-9]+)$/i.test(outcome.name) && !/\b(other|another) team\b/i.test(outcome.name),
  );
  const series = listedOutcomes
    .slice(0, 4)
    .map((outcome) => ({
      id: outcome.id,
      name: outcome.name,
      color: outcome.color,
      live: snapshots[outcome.id]?.mid ?? outcome.priceTenths,
      points: candles
        .filter((point) => point.outcomeId === outcome.id)
        .map((point) => ({ ts: point.ts, priceTenths: point.priceTenths })),
    }));
  const venues = (question.meta?.venues ?? {}) as Record<string, { bids?: { price: number; qty: number }[]; asks?: { price: number; qty: number }[] }>;
  const books = Object.fromEntries(
    question.outcomes.map((outcome) => [outcome.id, venueOnlyBook(snapshots[outcome.id], venues[outcome.id])]),
  );
  const tape = venueTape.slice(0, 8);
  const listed = listedOutcomes;
  const tab = query.tab === "rules" ? "rules" : "comments";
  const pair = question.kind === "match" ? teamPair(question.outcomes) : null;

  return (
    <div className="mx-auto grid max-w-[1180px] gap-6 px-4 py-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div>
        <div className="flex items-center gap-2 text-sm text-[#9a9aa6]">
          <Link href={`/${question.category}`} className="capitalize hover:text-white">
            {question.category}
          </Link>
          <span>›</span>
          <Link href={`/${question.category}`} className="hover:text-white">
            {question.subcategory}
          </Link>
          <span className="ml-auto">
            <ShareButton />
          </span>
        </div>
        {pair ? (
          <MatchHeader left={pair[0]} right={pair[1]} kickoff={question.closesAt} volumeMicro={question.volumeMicro} source={question.source} live={question.live} />
        ) : (
        <div className="mt-3 flex items-center gap-3">
          <Crest badge={question.subcategory.slice(0, 3).toUpperCase()} color="#2a2a30" image={localCrest(question.subcategory) || question.imageUrl || (/bitcoin/i.test(`${question.subcategory} ${question.title}`) ? localCrest("Bitcoin") : null)} />
          {question.live ? (
            <div className="flex flex-wrap items-end gap-6">
              <Score name={question.outcomes[0]?.name} badge={question.outcomes[0]?.badge} color={question.outcomes[0]?.color} image={question.outcomes[0]?.imageUrl} score={question.live.leftScore} chance={question.outcomes[0]?.priceTenths ?? 0} />
              <div className="text-center">
                <p className="text-xs text-[#ff6b6b]">Live {question.live.period} {question.live.clock}</p>
                <p className="text-4xl font-semibold tracking-tight">
                  {question.live.leftScore}
                  <span className="px-3 text-[#8d8d98]">–</span>
                  {question.live.rightScore}
                </p>
              </div>
              <Score name={question.outcomes[1]?.name} badge={question.outcomes[1]?.badge} color={question.outcomes[1]?.color} image={question.outcomes[1]?.imageUrl} score={question.live.rightScore} chance={question.outcomes[1]?.priceTenths ?? 0} />
            </div>
          ) : (
            <h1 className="text-[32px] font-semibold tracking-tight">{question.title}</h1>
          )}
        </div>
        )}
        {question.rewards ? <p className="mt-2 inline-flex rounded-full bg-[#1c1c20] px-2 py-1 text-xs text-[#d7d7de]">Rewards</p> : null}
        {question.live ? <p className="mt-2 text-sm text-[#9a9aa6]">{question.live.note}</p> : null}
        <MarketLive
          slug={question.slug}
          series={series}
          outcomes={question.outcomes.map((outcome) => ({
            id: outcome.id,
            name: outcome.name,
            priceTenths: snapshots[outcome.id]?.mid ?? outcome.priceTenths,
            color: outcome.color,
            badge: outcome.badge,
            imageUrl: outcome.imageUrl,
          }))}
          books={books}
          fills={tape}
          volumeMicro={question.volumeMicro}
          closesAt={question.closesAt}
          status={question.status}
          live={question.live}
        >
          <ul className="mt-6">
            {listed.map((outcome) => {
              const price = snapshots[outcome.id]?.mid ?? outcome.priceTenths;
              const noPrice = Math.min(999, Math.max(1, 1000 - price));
              return (
                <li key={outcome.id} className="flex items-center gap-3 border-b border-white/[0.06] py-3">
                  <Crest badge={outcome.badge} color={outcome.color} image={outcome.imageUrl} />
                  <span className="min-w-0 flex-1 font-medium">{outcome.name}</span>
                  <span className="w-12 text-right text-lg font-semibold">{formatPct(price)}</span>
                  <Link
                    href={`/markets/${question.slug}?outcome=${outcome.id}`}
                    className="rounded-lg bg-[#328c44] px-3 py-1.5 text-sm font-medium text-white"
                  >
                    Yes <OddsText tenths={price} />
                  </Link>
                  <Link
                    href={`/markets/${question.slug}?outcome=${outcome.id}`}
                    className="rounded-lg bg-[#6e3038] px-3 py-1.5 text-sm font-medium text-white"
                  >
                    No <OddsText tenths={noPrice} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </MarketLive>
        <div className="mt-6 flex gap-4 text-sm">
          <Link href={`/markets/${question.slug}`} className={tab === "comments" ? "border-b-2 border-white pb-1" : "text-[#9a9aa6]"}>
            Comments
          </Link>
          <Link href={`/markets/${question.slug}?tab=rules`} className={tab === "rules" ? "border-b-2 border-white pb-1" : "text-[#9a9aa6]"}>
            Rules
          </Link>
        </div>
        {tab === "rules" ? (
          <p className="mt-4 text-sm text-[#c8c8d0]">{question.blurb ?? "This market settles on the outcome named in the title."}</p>
        ) : (
          <ul className="mt-2 divide-y divide-white/[0.06] text-sm">
            {tape.length === 0 ? <li className="py-3 text-[#8d8d98]">No comments yet. Recent trades show up here.</li> : null}
            {tape.map((fill) => (
              <li key={fill.id} className="flex justify-between py-2">
                <span>
                  {fill.takerName} {fill.side}
                </span>
                <span>
                  {formatUsd(fill.notionalMicro)} at {formatAsk(fill.priceTenths)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Ticket question={question} signedIn={Boolean(session)} cashMicro={session?.cashMicro ?? 0} initialOutcomeId={query.outcome} />
    </div>
  );
}

function teamPair<T extends { name: string }>(outcomes: T[]): [T, T] | null {
  const teams = outcomes.filter((outcome) => !/^(yes|no|draw|over|under|field|other)$/i.test(outcome.name.trim()));
  if (teams.length !== 2) return null;
  return [teams[0], teams[1]];
}

function kickoffLabel(iso: string | null) {
  if (!iso) return "Kickoff";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Kickoff";
  return date.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function MatchHeader({
  left,
  right,
  kickoff,
  volumeMicro,
  source,
  live,
}: {
  left: { name: string; badge: string; color: string; imageUrl: string | null };
  right: { name: string; badge: string; color: string; imageUrl: string | null };
  kickoff: string | null;
  volumeMicro: number;
  source: "polymarket" | "kalshi";
  live: { period: string; clock: string; leftScore: number; rightScore: number } | null;
}) {
  return (
    <header className="mt-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <Crest badge={left.badge} color={left.color} image={left.imageUrl} size={44} />
          <span className="truncate text-lg font-semibold">{left.name}</span>
        </div>
        <div className="px-2 text-center text-sm text-[#9a9aa6]">
          {live ? (
            <p className="text-2xl font-semibold tracking-tight text-white">
              {live.leftScore}
              <span className="px-2 text-[#8d8d98]">–</span>
              {live.rightScore}
            </p>
          ) : (
            <p>{kickoffLabel(kickoff)}</p>
          )}
          {live ? <p className="text-xs text-[#ff6b6b]">Live {live.period} {live.clock}</p> : null}
        </div>
        <div className="flex min-w-0 items-center justify-end gap-3">
          <span className="truncate text-lg font-semibold">{right.name}</span>
          <Crest badge={right.badge} color={right.color} image={right.imageUrl} size={44} />
        </div>
      </div>
      <p className="mt-3 text-sm text-[#9a9aa6]">
        {formatVol(volumeMicro)} Vol. · {source === "kalshi" ? "Kalshi" : "Polymarket"}
      </p>
    </header>
  );
}

function Score({ name, badge, color, image, score, chance }: { name?: string; badge?: string; color?: string; image?: string | null; score: number; chance: number }) {
  return (
    <div>
      <div className="flex items-center gap-2 text-sm">
        <Crest badge={badge ?? "•"} color={color ?? "#444"} image={image} />
        {name}
      </div>
      <p className="text-4xl font-semibold">{score}</p>
      <p className="text-sm text-[#9a9aa6]">{formatPct(chance)}</p>
    </div>
  );
}
