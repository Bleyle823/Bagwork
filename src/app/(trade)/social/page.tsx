import { Countdown } from "@/components/trade/bits";
import { leaderboard, recentFills } from "@/lib/db";
import { PRIZE_ENDS_AT, PRIZE_POOL_MICRO } from "@/lib/catalog";
import { formatUsd } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function SocialPage() {
  const [leaders, fills] = await Promise.all([leaderboard(), recentFills(20)]);
  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8 lg:grid-cols-2">
      <section>
        <h1 className="text-3xl font-semibold">Weekly board</h1>
        <p className="mt-2 text-[#ffb088]">{formatUsd(PRIZE_POOL_MICRO, 0)} prize pool · <Countdown iso={PRIZE_ENDS_AT} /></p>
        <ol className="mt-4 divide-y divide-white/5">
          {leaders.map((leader, index) => (
            <li key={leader.name} className="flex items-center justify-between py-3">
              <span>{index + 1}. {leader.name}</span>
              <span className="text-[#8ee0b0]">{formatUsd(leader.pnlMicro, 0)}</span>
            </li>
          ))}
        </ol>
      </section>
      <section>
        <h2 className="text-xl font-medium">Tape</h2>
        <ul className="mt-4 divide-y divide-white/5 text-sm">
          {fills.map((fill) => (
            <li key={fill.id} className="py-3">
              <span className="text-white">{fill.takerName}</span> bought {formatUsd(fill.notionalMicro, 0)} of {fill.title}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
