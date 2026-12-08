import Link from "next/link";
import { notFound } from "next/navigation";
import { PnlChart } from "@/components/trade/chart";
import { FollowButton } from "@/components/trade/follow-button";
import { StatHeader, signedTone } from "@/components/trade/stat-header";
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
  const positionsValue = trader.positions.reduce((sum, position) => sum + Math.floor((position.sharesMicro * position.priceTenths) / 1000), 0);

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-6 lg:grid-cols-[320px_minmax(0,1fr)]">
      <div>
        <StatHeader
          name={trader.name}
          figures={[
            { label: "Positions", value: formatUsd(positionsValue) },
            { label: "Open stake", value: formatUsd(trader.openStakeMicro) },
            { label: "PnL", value: formatUsd(trader.pnlMicro), tone: signedTone(trader.pnlMicro) },
            { label: "Volume", value: formatVol(trader.volumeMicro) },
          ]}
        />
        {session && session.displayName.toLowerCase() === trader.name.toLowerCase() ? null : (
          <div className="mt-4">
            <FollowButton name={trader.name} following={following} />
          </div>
        )}
        <p className="mt-3 text-sm text-[#9a9aa6]">{trader.followers} followers · {trader.buys} buys · {trader.sells} sells</p>
      </div>
      <section>
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-sm text-[#9a9aa6]">Profit/Loss</h2>
            <p className={`text-4xl font-semibold ${trader.pnlMicro < 0 ? "text-[#ff8d97]" : "text-[#43ae53]"}`}>{formatUsd(trader.pnlMicro)}</p>
            <p className="text-sm text-[#8d8d98]">All time</p>
          </div>
        </div>
        <div className="mt-4 h-40 rounded-2xl border border-white/5 bg-[#141418] p-3">
          <PnlChart points={trader.series.length ? trader.series : [0, trader.pnlMicro]} />
        </div>
        <div className="mt-6 flex gap-6 text-sm">
          <span className="border-b border-white pb-2">Positions</span>
          <span className="pb-2 text-[#8d8d98]">Activity</span>
        </div>
        {trader.positions.length === 0 ? <p className="mt-6 text-sm text-[#8d8d98]">No open positions.</p> : null}
        <ul className="mt-2 divide-y divide-white/5">
          {trader.positions.map((position) => (
            <li key={position.outcomeId} className="flex items-center justify-between py-3 text-sm">
              <Link href={`/markets/${position.questionSlug}`}>
                <span className="block">{position.title}</span>
                <span className="text-[#8d8d98]">{position.name}</span>
              </Link>
              <span>{formatUsd(Math.floor((position.sharesMicro * position.priceTenths) / 1000))}</span>
            </li>
          ))}
        </ul>
        <h3 className="mt-8 text-sm text-[#9a9aa6]">Activity</h3>
        <ul className="mt-2 divide-y divide-white/5">
          {trader.activity.slice().reverse().slice(0, 12).map((fill) => {
            const body = (
              <>
                <span className="block">{fill.title}</span>
                <span className="text-[#8d8d98]">{fill.side} {fill.outcome || "outcome"} at {formatAsk(fill.priceTenths)}</span>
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
