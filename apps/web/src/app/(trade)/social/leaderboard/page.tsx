import Link from "next/link";
import { FollowButton } from "@/components/trade/follow-button";
import { SocialNav } from "@/components/trade/social-nav";
import { followedNames, rankTraders } from "@/lib/db";
import { formatUsd, formatVol } from "@/lib/money";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function LeaderboardPage() {
  const session = await readSession().catch(() => null);
  const [leaders, following] = await Promise.all([
    rankTraders(25).catch(() => []),
    session ? followedNames(session.accountId).catch(() => []) : Promise.resolve([]),
  ]);
  const followed = new Set(following.map((name) => name.toLowerCase()));
  const ranked = leaders.filter((leader) => leader.volumeMicro > 0 || leader.pnlMicro !== 0);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <SocialNav section="leaderboard" />
      <ol className="mt-2">
        {ranked.length === 0 ? <li className="py-8 text-sm text-[#8d8d98]">No ranked traders yet. A paper trade puts a name on the board.</li> : null}
        {ranked.map((leader, index) => (
          <li key={leader.name} className="flex items-center gap-3 border-b border-white/5 py-3">
            <span className="w-8 text-sm text-[#8d8d98]">{index + 1}</span>
            <Link href={`/traders/${encodeURIComponent(leader.name)}`} className="grid h-9 w-9 place-items-center rounded-full bg-[#2a2a30] text-xs">
              {leader.name.slice(0, 2).toUpperCase()}
            </Link>
            <Link href={`/traders/${encodeURIComponent(leader.name)}`} className="min-w-0 flex-1 text-sm font-medium">
              {leader.name}
            </Link>
            <span className="w-20 text-right text-xs text-[#8d8d98]">{formatVol(leader.volumeMicro)}</span>
            <span className={`w-24 text-right text-sm ${leader.pnlMicro < 0 ? "text-[#ff8d97]" : "text-[#8ee0b0]"}`}>
              {leader.pnlMicro >= 0 ? "+" : ""}
              {formatUsd(leader.pnlMicro)}
            </span>
            {session && session.displayName.toLowerCase() === leader.name.toLowerCase() ? null : (
              <FollowButton name={leader.name} following={followed.has(leader.name.toLowerCase())} />
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
