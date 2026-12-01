import Link from "next/link";
import { notFound } from "next/navigation";
import { ChanceChart } from "@/components/trade/chart";
import { Crest, When } from "@/components/trade/bits";
import { OrderBook } from "@/components/trade/order-book";
import { Ticket } from "@/components/trade/ticket";
import { touchLadder } from "@bagwork/engine";
import { getCandles, getQuestion, recentFills, restingOrders } from "@/lib/db";
import { readSession } from "@/lib/session";
import { formatAsk, formatPct, formatUsd, formatVol } from "@/lib/money";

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
  const [candles, session, fills, resting] = await Promise.all([
    getCandles(question.outcomes.map((outcome) => outcome.id)).catch(() => []),
    readSession().catch(() => null),
    recentFills(40).catch(() => []),
    restingOrders(question.id).catch(() => []),
  ]);
  const series = question.outcomes
    .filter((outcome) => outcome.name !== "Field")
    .slice(0, 4)
    .map((outcome) => ({
      name: outcome.name,
      color: outcome.color,
      live: outcome.priceTenths,
      points: candles
        .filter((point) => point.outcomeId === outcome.id)
        .map((point) => ({ ts: point.ts, priceTenths: point.priceTenths })),
    }));
  const books = Object.fromEntries(
    question.outcomes.map((outcome) => [
      outcome.id,
      touchLadder(
        outcome.priceTenths,
        resting.filter((order) => order.outcomeId === outcome.id),
        8,
      ),
    ]),
  );
  const tape = fills.filter((fill) => fill.questionId === question.id).slice(0, 8);
  const listed = question.outcomes.filter((outcome) => outcome.name !== "Field");
  const tab = query.tab === "rules" ? "rules" : "comments";

  return (
    <div className="mx-auto grid max-w-[1180px] gap-6 px-4 py-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div>
        <p className="text-sm text-[#9a9aa6]">
          <Link href={`/${question.category}`} className="capitalize hover:text-white">
            {question.category}
          </Link>
          <span> › {question.subcategory}</span>
        </p>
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
            <h1 className="text-3xl font-semibold tracking-tight">{question.title}</h1>
          )}
        </div>
        {question.rewards ? <p className="mt-2 inline-flex rounded-full bg-[#1c1c20] px-2 py-1 text-xs text-[#d7d7de]">Rewards</p> : null}
        {question.live ? <p className="mt-2 text-sm text-[#9a9aa6]">{question.live.note}</p> : null}
        <div className="mt-4 h-[300px]">
          <ChanceChart series={series} height={280} />
        </div>
        <p className="mt-1 text-xs text-[#8d8d98]">
          {formatVol(question.volumeMicro)} Vol. · <When iso={question.closesAt} status={question.status} live={question.live} />
        </p>
        <h2 className="mt-8 text-sm text-[#9a9aa6]">Outcomes</h2>
        <ul className="mt-1">
          {listed.map((outcome) => {
            const noish = /^(no|down|below)$/i.test(outcome.name);
            return (
              <li key={outcome.id} className="flex items-center gap-3 border-b border-white/[0.06] py-3">
                <Crest badge={outcome.badge} color={outcome.color} image={outcome.imageUrl} />
                <span className="min-w-0 flex-1 font-medium">{outcome.name}</span>
                <span className="w-12 text-right text-lg font-semibold">{formatPct(outcome.priceTenths)}</span>
                <Link
                  href={`/markets/${question.slug}?outcome=${outcome.id}`}
                  className={`rounded-lg px-3 py-1.5 text-sm text-white ${noish ? "bg-[#6e3038]" : "bg-[#328c44]"}`}
                >
                  {outcome.name} {formatAsk(outcome.priceTenths)}
                </Link>
              </li>
            );
          })}
        </ul>
        <OrderBook
          outcomes={question.outcomes.map((outcome) => ({
            id: outcome.id,
            name: outcome.name,
            priceTenths: outcome.priceTenths,
            color: outcome.color,
            badge: outcome.badge,
            imageUrl: outcome.imageUrl,
          }))}
          books={books}
          fills={tape}
        />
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
