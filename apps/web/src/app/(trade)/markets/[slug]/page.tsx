import Link from "next/link";
import { notFound } from "next/navigation";
import { ChanceChart } from "@/components/trade/chart";
import { Crest, When } from "@/components/trade/bits";
import { Ticket } from "@/components/trade/ticket";
import { touchLadder } from "@bagwork/engine";
import { getCandles, getQuestion, recentFills, restingOrders } from "@/lib/db";
import { readSession } from "@/lib/session";
import { formatAsk, formatPct, formatShares, formatUsd, formatVol } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function MarketPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const question = await getQuestion(slug).catch(() => null);
  if (!question) notFound();
  const [candles, session, fills, resting] = await Promise.all([
    getCandles(question.outcomes.map((outcome) => outcome.id)).catch(() => []),
    readSession().catch(() => null),
    recentFills(40).catch(() => []),
    restingOrders(question.id).catch(() => []),
  ]);
  const series = question.outcomes.map((outcome) => ({
    name: outcome.name,
    color: outcome.color,
    points: candles.filter((point) => point.outcomeId === outcome.id).map((point) => point.priceTenths),
  }));
  const tape = fills.filter((fill) => fill.questionId === question.id).slice(0, 8);

  return (
    <div className="mx-auto grid max-w-[1100px] gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div>
        <p className="text-sm text-[#9a9aa6]">
          <Link href={`/${question.category}`}>{question.category}</Link>
          <span> / {question.subcategory}</span>
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-6">
          {question.live ? (
            <div className="flex items-end gap-6">
              <Score name={question.outcomes[0]?.name} badge={question.outcomes[0]?.badge} color={question.outcomes[0]?.color} image={question.outcomes[0]?.imageUrl} score={question.live.leftScore} chance={question.outcomes[0]?.priceTenths ?? 0} />
              <div className="text-center">
                <p className="text-xs text-[#ff6b6b]">Live {question.live.period} {question.live.clock}</p>
                <p className="text-4xl font-semibold tracking-tight">{question.live.leftScore}<span className="px-3 text-[#8d8d98]">–</span>{question.live.rightScore}</p>
              </div>
              <Score name={question.outcomes[1]?.name} badge={question.outcomes[1]?.badge} color={question.outcomes[1]?.color} image={question.outcomes[1]?.imageUrl} score={question.live.rightScore} chance={question.outcomes[1]?.priceTenths ?? 0} />
            </div>
          ) : (
            <h1 className="text-3xl font-semibold tracking-tight">{question.title}</h1>
          )}
        </div>
        {question.live ? <p className="mt-2 text-sm text-[#9a9aa6]">{question.live.note}</p> : null}
        <p className="mt-2 text-sm text-[#9a9aa6]">
          {formatVol(question.volumeMicro)} Vol. · <When iso={question.closesAt} status={question.status} live={question.live} />
        </p>
        <div className="mt-4 h-[280px] rounded-2xl border border-white/5 bg-[#141418] p-2">
          <ChanceChart series={series} height={260} />
        </div>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          {question.outcomes.map((outcome) => (
            <span key={outcome.id} className="inline-flex items-center gap-2 rounded-full bg-white/5 px-3 py-1">
              <Crest badge={outcome.badge} color={outcome.color} image={outcome.imageUrl} />
              {outcome.name} {formatPct(outcome.priceTenths)} · {formatAsk(outcome.priceTenths)}
            </span>
          ))}
        </div>
        <h2 className="mt-8 text-sm text-[#9a9aa6]">Book</h2>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {question.outcomes.slice(0, 2).map((outcome) => {
            const ladder = touchLadder(
              outcome.priceTenths,
              resting.filter((order) => order.outcomeId === outcome.id),
            );
            return (
              <div key={outcome.id} className="rounded-2xl border border-white/5 bg-[#141418] p-3 text-sm">
                <p className="mb-2 font-medium">{outcome.name}</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="mb-1 text-xs text-[#9a9aa6]">Bids</p>
                    {ladder.bids.map((level) => (
                      <p key={`b-${level.price}-${level.house}`} className="flex justify-between py-0.5">
                        <span className="text-[#3dd68c]">{formatAsk(level.price)}</span>
                        <span className="text-[#9a9aa6]">{formatShares(level.qty)}</span>
                      </p>
                    ))}
                  </div>
                  <div>
                    <p className="mb-1 text-xs text-[#9a9aa6]">Asks</p>
                    {ladder.asks.map((level) => (
                      <p key={`a-${level.price}-${level.house}`} className="flex justify-between py-0.5">
                        <span className="text-[#ffb4bc]">{formatAsk(level.price)}</span>
                        <span className="text-[#9a9aa6]">{formatShares(level.qty)}</span>
                      </p>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <h2 className="mt-8 text-sm text-[#9a9aa6]">Recent trades</h2>
        <ul className="mt-2 divide-y divide-white/5 text-sm">
          {tape.length === 0 ? <li className="py-3 text-[#8d8d98]">No prints yet.</li> : null}
          {tape.map((fill) => (
            <li key={fill.id} className="flex justify-between py-2">
              <span>{fill.takerName} {fill.side}</span>
              <span>{formatUsd(fill.notionalMicro)} at {formatAsk(fill.priceTenths)}</span>
            </li>
          ))}
        </ul>
      </div>
      <Ticket question={question} signedIn={Boolean(session)} cashMicro={session?.cashMicro ?? 0} />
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
