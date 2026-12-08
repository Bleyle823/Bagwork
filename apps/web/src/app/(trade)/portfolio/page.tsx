import { PortfolioDesk } from "@/components/trade/portfolio-desk";
import { accountChainSummary, portfolio, traderProfile } from "@/lib/db";
import { readSession } from "@/lib/session";
import type { ComboView } from "@/lib/types";

export const dynamic = "force-dynamic";

const OPEN = new Set(["open", "executed"]);
const CLOSED = new Set(["cashed_out", "settled", "cancelled"]);

function comboTitle(legs: ComboView["legs"]) {
  if (legs.length === 0) return "Vault lock";
  return legs.map((leg) => (leg.side === "no" ? `No ${leg.name}` : leg.name)).join(" · ");
}

function comboDetail(legs: ComboView["legs"]) {
  return legs.map((leg) => `${leg.side === "no" ? `No ${leg.name}` : leg.name} — ${leg.title}`).join("\n");
}

export default async function PortfolioPage() {
  const session = await readSession().catch(() => null);
  const book = session
    ? await portfolio(session.accountId)
    : { positions: [], orders: [], quotes: [], combos: [] };
  const openCombos = book.combos.filter((combo) => OPEN.has(combo.status));
  const closedCombos = book.combos.filter((combo) => CLOSED.has(combo.status));
  const marked =
    book.positions.reduce((sum, position) => sum + Math.floor((position.sharesMicro * position.priceTenths) / 1000), 0) +
    openCombos.reduce((sum, combo) => sum + combo.stakeMicro, 0);
  const profile = session ? await traderProfile(session.displayName).catch(() => null) : null;
  const chain = session ? await accountChainSummary(session.accountId).catch(() => null) : null;

  return (
    <PortfolioDesk
      signedIn={Boolean(session)}
      name={session?.displayName || session?.email || "Portfolio"}
      cash={session?.cashMicro ?? 0}
      positionsValue={marked}
      openStake={
        book.positions.reduce((sum, position) => sum + position.costMicro, 0) +
        openCombos.reduce((sum, combo) => sum + combo.stakeMicro, 0)
      }
      volumeMicro={chain?.volumeMicro || profile?.volumeMicro || 0}
      positions={[
        ...book.positions.map((position) => ({
          id: position.outcomeId,
          href: `/markets/${position.questionSlug}`,
          title: position.title,
          name: position.name,
          value: Math.floor((position.sharesMicro * position.priceTenths) / 1000),
          imageUrl: position.imageUrl,
          badge: position.badge,
          color: position.color,
          priceTenths: position.priceTenths,
        })),
        ...openCombos.map((combo) => ({
          id: combo.id,
          href: "/combo",
          title: comboTitle(combo.legs),
          name: combo.legs.length === 0 ? "Indexed from the chain" : `${combo.makerName} · ${combo.legs.length} ${combo.legs.length === 1 ? "leg" : "legs"}`,
          detail: comboDetail(combo.legs),
          legs: combo.legs.map((leg) => ({
            title: leg.title,
            name: leg.side === "no" && !leg.name.toLowerCase().startsWith("no ") ? `No ${leg.name}` : leg.name,
            priceTenths: leg.priceTenths,
            color: leg.color,
            badge: leg.badge,
            imageUrl: leg.imageUrl,
          })),
          value: combo.payoutMicro,
          stake: combo.stakeMicro,
          status: combo.status,
          cashable: combo.legs.length > 0,
          lockSignature: combo.lockSignature,
          settleSignature: combo.settleSignature,
        })),
      ]}
      orders={[
        ...openCombos.filter((combo) => combo.legs.length > 0).map((combo) => ({
          id: `order-${combo.id}`,
          href: "/combo",
          title: comboTitle(combo.legs),
          name: `Locked · ${combo.makerName}`,
          detail: comboDetail(combo.legs),
          legs: combo.legs.map((leg) => ({
            title: leg.title,
            name: leg.side === "no" && !leg.name.toLowerCase().startsWith("no ") ? `No ${leg.name}` : leg.name,
            priceTenths: leg.priceTenths,
            color: leg.color,
            badge: leg.badge,
            imageUrl: leg.imageUrl,
          })),
          value: combo.payoutMicro,
          stake: combo.stakeMicro,
          status: combo.status,
          lockSignature: combo.lockSignature,
          settleSignature: combo.settleSignature,
        })),
        ...book.quotes.map((quote) => ({
          id: quote.id,
          href: "/combo",
          title: comboTitle(quote.legs),
          name: quote.status === "quoted" ? "Quoted · waiting to lock" : "Waiting for quote",
          detail: comboDetail(quote.legs),
          value: quote.stakeMicro,
          stake: quote.stakeMicro,
          status: quote.status,
        })),
        ...book.orders.map((order) => ({
          id: order.id,
          href: order.questionSlug ? `/markets/${order.questionSlug}` : undefined,
          title: order.title,
          name: `${order.side} ${order.name}`,
          label: `${order.side} ${order.name}`,
          value: order.remainingMicro,
          status: `${(order.priceTenths / 10).toFixed(1)}¢ remaining`,
        })),
      ]}
      history={closedCombos.map((combo) => ({
        id: combo.id,
        title: comboTitle(combo.legs),
        name: combo.makerName,
        label: combo.makerName,
        detail: comboDetail(combo.legs),
        value: combo.payoutMicro - combo.stakeMicro,
        stake: combo.stakeMicro,
        status: combo.status,
        lockSignature: combo.lockSignature,
        settleSignature: combo.settleSignature,
      }))}
      pnlMicro={profile?.pnlMicro || chain?.realizedPnlMicro || 0}
      pnlSeries={profile?.series ?? []}
    />
  );
}
