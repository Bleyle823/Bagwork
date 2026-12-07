import Link from "next/link";
import { notFound } from "next/navigation";
import { PnlChart } from "@/components/trade/chart";
import { FollowButton } from "@/components/trade/follow-button";
import { isFollowing, traderProfile } from "@/lib/db";
import { formatAsk, formatUsd, formatVol } from "@/lib/money";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function TraderPage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const trader = await traderProfile(decodeURIComponent(name)).catch(() => null);
  if (!trader) notFound();
  const session = await readSession().catch(() => null);
  const following = session ? await isFollowing(session.accountId, trader.name).catch(() => false) : false;

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      <section aria-label="Trader" className="rounded-3xl border border-line bg-card p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-surface text-sm">{trader.name.slice(0, 2).toUpperCase()}</span>
          <div>
            <h1 className="text-xl font-semibold">{trader.name}</h1>
            <p className="text-sm text-faint">{trader.followers} followers</p>
          </div>
        </div>
        {session && session.displayName.toLowerCase() === trader.name.toLowerCase() ? null : (
          <div className="mt-4">
            <FollowButton name={trader.name} following={following} />
          </div>
        )}
        <dl className="mt-6 grid grid-cols-3 gap-2 text-sm">
          <div>
            <dt className="text-faint">Volume</dt>
            <dd>{formatVol(trader.volumeMicro)}</dd>
          </div>
          <div>
            <dt className="text-faint">Buys</dt>
            <dd>{trader.buys}</dd>
          </div>
          <div>
            <dt className="text-faint">Sells</dt>
            <dd>{trader.sells}</dd>
          </div>
        </dl>
      </section>
      <section>
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-sm text-faint">Profit/Loss</h2>
            <p className={`text-4xl font-semibold ${trader.pnlMicro < 0 ? "text-[#ff8d97]" : "text-[#43ae53]"}`}>{formatUsd(trader.pnlMicro)}</p>
            <p className="text-sm text-faint">All time</p>
          </div>
        </div>
        <div className="mt-4 h-40 rounded-2xl border border-line bg-card p-3">
          <PnlChart points={trader.series.length ? trader.series : [0, trader.pnlMicro]} />
        </div>
        <div className="mt-6 flex gap-6 text-sm">
          <span className="border-b border-ink pb-2">Positions</span>
          <span className="pb-2 text-faint">Activity</span>
        </div>
        {trader.positions.length === 0 ? <p className="mt-6 text-sm text-faint">No open positions.</p> : null}
        <ul className="mt-2 divide-y divide-white/5">
          {trader.positions.map((position) => (
            <li key={position.outcomeId} className="flex items-center justify-between py-3 text-sm">
              <Link href={`/markets/${position.questionSlug}`}>
                <span className="block">{position.title}</span>
                <span className="text-faint">{position.name}</span>
              </Link>
              <span>{formatUsd(Math.floor((position.sharesMicro * position.priceTenths) / 1000))}</span>
            </li>
          ))}
        </ul>
        <h3 className="mt-8 text-sm text-faint">Activity</h3>
        <ul className="mt-2 divide-y divide-white/5">
          {trader.activity.slice().reverse().slice(0, 12).map((fill) => {
            const body = (
              <>
                <span className="block">{fill.title}</span>
                <span className="text-faint">{fill.side} {fill.outcome || "outcome"} at {formatAsk(fill.priceTenths)}</span>
              </>
            );
            return (
              <li key={fill.id} className="flex items-center justify-between py-3 text-sm">
                {fill.slug ? <Link href={`/markets/${fill.slug}`}>{body}</Link> : <span>{body}</span>}
                <span>{formatUsd(fill.notionalMicro)}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
