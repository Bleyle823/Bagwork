import { SocialFeed } from "@/components/trade/social-feed";
import { leaderboard, recentFills } from "@/lib/db";
import { PRIZE_POOL_MICRO } from "@/lib/catalog";
import { formatUsd } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function SocialPage() {
  let rows: { id: string; name: string; action: string; when: string; title: string; pnlMicro: number }[] = [];
  let leaders: { name: string; pnlMicro: number }[] = [];
  try {
    const [board, fills] = await Promise.all([leaderboard(), recentFills(20)]);
    leaders = board.map((leader) => ({ name: leader.name, pnlMicro: leader.pnlMicro }));
    rows = fills.map((fill) => ({
      id: fill.id,
      name: fill.takerName || "trader",
      action: fill.side === "sell" ? "sold" : "bought",
      when: "just now",
      title: fill.title ?? "Market",
      pnlMicro: fill.side === "sell" ? fill.notionalMicro : -fill.notionalMicro,
    }));
  } catch {
    rows = [];
  }
  return <SocialFeed rows={rows} leaders={leaders} prize={formatUsd(PRIZE_POOL_MICRO, 0)} />;
}
