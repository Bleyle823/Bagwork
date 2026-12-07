import Link from "next/link";
import { SocialNav } from "@/components/trade/social-nav";
import { followedNames, recentFills } from "@/lib/db";
import { formatAsk, formatUsd } from "@/lib/money";
import { formatAgo } from "@/lib/time";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function FollowingPage() {
  const session = await readSession().catch(() => null);
  const names = session ? await followedNames(session.accountId).catch(() => []) : [];
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  const fills = session ? (await recentFills(80).catch(() => [])).filter((fill) => wanted.has(fill.takerName.toLowerCase())) : [];

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <SocialNav section="feed" scope="following" />
      {!session ? <p className="py-8 text-sm text-faint">Sign in to see traders you follow.</p> : null}
      {session && names.length === 0 ? <p className="py-8 text-sm text-faint">You are not following anyone yet.</p> : null}
      {session && names.length > 0 && fills.length === 0 ? <p className="py-8 text-sm text-faint">No recent trades from traders you follow.</p> : null}
      <ul className="divide-y divide-white/5">
        {fills.map((fill) => (
          <li key={fill.id} className="py-3 text-sm">
            <Link href={`/traders/${encodeURIComponent(fill.takerName)}`} className="font-medium">{fill.takerName}</Link>{" "}
            <span className="text-faint">{fill.side === "sell" ? "sold" : "bought"}</span>{" "}
            <span className="text-faint">{formatAgo(fill.createdAt)}</span>
            <p className="text-muted">{fill.title}</p>
            <p className="text-xs text-faint">{formatUsd(fill.notionalMicro)} at {formatAsk(fill.priceTenths)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
