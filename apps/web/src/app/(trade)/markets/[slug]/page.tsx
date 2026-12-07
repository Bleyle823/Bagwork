import Link from "next/link";
import { notFound } from "next/navigation";
import { Crest, ShareButton } from "@/components/trade/bits";
import { MarketLive } from "@/components/trade/market-live";
import { Ticket } from "@/components/trade/ticket";
import { getBookSnapshots, getCandles, getQuestion, getVenueTape, watchMarket } from "@/lib/db";
import { venueOnlyBook } from "@/lib/venue-book";
import { readSession } from "@/lib/session";
import { formatAmerican, formatAsk, formatPct, formatUsd } from "@/lib/money";
import { colorSeries } from "@bagwork/venues/chart-colors";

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
  const series = colorSeries(
    listedOutcomes.slice(0, 4).map((outcome) => ({
      name: outcome.name,
      color: outcome.color,
      live: snapshots[outcome.id]?.mid ?? outcome.priceTenths,
      points: candles
        .filter((point) => point.outcomeId === outcome.id)
        .map((point) => ({ ts: point.ts, priceTenths: point.priceTenths })),
    })),
  );
  const venues = (question.meta?.venues ?? {}) as Record<string, { bids?: { price: number; qty: number }[]; asks?: { price: number; qty: number }[] }>;
  const books = Object.fromEntries(
    question.outcomes.map((outcome) => [outcome.id, venueOnlyBook(snapshots[outcome.id], venues[outcome.id])]),
  );
  const tape = venueTape.slice(0, 8);
  const listed = listedOutcomes;
  const tab = query.tab === "rules" ? "rules" : "comments";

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
        <div className="mt-3 flex items-center gap-3">
          <Crest badge={question.subcategory.slice(0, 3).toUpperCase()} color="#2a2a30" image={question.imageUrl} />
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
                    Yes {formatAmerican(price)}
                  </Link>
                  <Link
                    href={`/markets/${question.slug}?outcome=${outcome.id}`}
                    className="rounded-lg bg-[#6e3038] px-3 py-1.5 text-sm font-medium text-white"
                  >
                    No {formatAmerican(noPrice)}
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
