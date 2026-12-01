import Link from "next/link";
import { FollowButton } from "@/components/trade/follow-button";
import { SocialNav } from "@/components/trade/social-nav";
import { followedNames, rankTraders, recentFills } from "@/lib/db";
import { formatAsk, formatUsd } from "@/lib/money";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function SocialPage() {
  const session = await readSession().catch(() => null);
  const [fills, leaders, following] = await Promise.all([
    recentFills(40).catch(() => []),
    rankTraders(8).catch(() => []),
    session ? followedNames(session.accountId).catch(() => []) : Promise.resolve([]),
  ]);
  const followed = new Set(following.map((name) => name.toLowerCase()));

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section>
        <SocialNav section="feed" scope="everyone" />
        <ul className="divide-y divide-white/5">
          {fills.length === 0 ? <li className="py-8 text-sm text-[#8d8d98]">Trades from the book show up here.</li> : null}
          {fills.map((fill) => (
            <li key={fill.id} className="flex items-center gap-3 py-3">
              <Link href={`/traders/${encodeURIComponent(fill.takerName)}`} className="grid h-9 w-9 place-items-center rounded-full bg-[#2a2a30] text-xs">
                {fill.takerName.slice(0, 2).toUpperCase()}
              </Link>
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <Link href={`/traders/${encodeURIComponent(fill.takerName)}`} className="font-medium">{fill.takerName}</Link>{" "}
                  <span className="text-[#9a9aa6]">{fill.side === "sell" ? "sold" : "bought"}</span>
                </p>
                <p className="truncate text-sm text-[#d7d7de]">{fill.title}</p>
                <p className="text-xs text-[#8d8d98]">{formatUsd(fill.notionalMicro)} at {formatAsk(fill.priceTenths)}</p>
              </div>
              {session && session.displayName.toLowerCase() === fill.takerName.toLowerCase() ? null : (
                <FollowButton name={fill.takerName} following={followed.has(fill.takerName.toLowerCase())} />
              )}
            </li>
          ))}
        </ul>
      </section>
      <aside>
        <h2 className="text-sm text-[#9a9aa6]">Traders to follow</h2>
        <ul className="mt-3 space-y-3">
          {leaders.length === 0 ? <li className="text-sm text-[#8d8d98]">Ranks appear after the first trades.</li> : null}
          {leaders.slice(0, 6).map((leader) => (
            <li key={leader.name} className="flex items-center gap-2">
              <Link href={`/traders/${encodeURIComponent(leader.name)}`} className="min-w-0 flex-1 text-sm">
                <span className="block font-medium">{leader.name}</span>
                <span className={leader.pnlMicro < 0 ? "text-[#ff8d97]" : "text-[#8ee0b0]"}>{formatUsd(leader.pnlMicro)} this week</span>
              </Link>
              {session && session.displayName.toLowerCase() === leader.name.toLowerCase() ? null : (
                <FollowButton name={leader.name} following={followed.has(leader.name.toLowerCase())} />
              )}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
