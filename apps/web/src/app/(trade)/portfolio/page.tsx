import { PortfolioDesk } from "@/components/trade/portfolio-desk";
import { portfolio, traderProfile } from "@/lib/db";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function PortfolioPage() {
  const session = await readSession().catch(() => null);
  const book = session
    ? await portfolio(session.accountId).catch(() => ({ positions: [], orders: [], combos: [] }))
    : { positions: [], orders: [], combos: [] };
  const marked = book.positions.reduce((sum, position) => sum + Math.floor((position.sharesMicro * position.priceTenths) / 1000), 0);
  const profile = session ? await traderProfile(session.displayName).catch(() => null) : null;

  return (
    <PortfolioDesk
      signedIn={Boolean(session)}
      cash={session?.cashMicro ?? 0}
      positionsValue={marked}
      positions={book.positions.map((position) => ({
        id: position.outcomeId,
        href: `/markets/${position.questionSlug}`,
        title: position.title,
        name: position.name,
        value: Math.floor((position.sharesMicro * position.priceTenths) / 1000),
      }))}
      orders={book.orders.map((order) => ({
        id: order.id,
        label: `${order.side} ${order.name}`,
        title: order.title,
      }))}
      history={book.combos.map((combo) => ({
        id: combo.id,
        label: combo.makerName,
        value: combo.payoutMicro - combo.stakeMicro,
      }))}
      pnlMicro={profile?.pnlMicro ?? 0}
      pnlSeries={profile?.series ?? []}
    />
  );
}
