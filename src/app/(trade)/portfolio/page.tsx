import Link from "next/link";
import { redirect } from "next/navigation";
import { RowAction } from "@/components/trade/actions";
import { portfolio } from "@/lib/db";
import { formatAsk, formatMult, formatShares, formatUsd } from "@/lib/money";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function PortfolioPage() {
  const session = await readSession();
  if (!session) redirect("/markets");
  const book = await portfolio(session.accountId);
  const marked = book.positions.reduce((sum, position) => sum + Math.floor((position.sharesMicro * position.priceTenths) / 1000), 0);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-3xl font-semibold">Portfolio</h1>
      <p className="mt-2 text-[#b7b7c2]">
        {session.displayName} · <span className="font-mono text-xs">{session.address}</span>
      </p>
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Paper cash" value={formatUsd(session.cashMicro)} />
        <Stat label="Shares at touch" value={formatUsd(marked)} />
        <Stat label="Open combos" value={String(book.combos.filter((combo) => combo.status === "open").length)} />
      </div>
      <h2 className="mt-8 text-lg font-medium">Shares</h2>
      <ul className="mt-2 divide-y divide-white/5">
        {book.positions.length === 0 ? <li className="py-4 text-sm text-[#8d8d98]">No shares yet. Buy an outcome from any market.</li> : null}
        {book.positions.map((position) => (
          <li key={position.outcomeId} className="flex items-center justify-between py-3 text-sm">
            <Link href={`/markets/${position.questionSlug}`}>
              <span className="block">{position.title}</span>
              <span className="text-[#9a9aa6]">{position.name} · {formatShares(position.sharesMicro)} shares</span>
            </Link>
            <span>{formatUsd(Math.floor((position.sharesMicro * position.priceTenths) / 1000))}</span>
          </li>
        ))}
      </ul>
      <h2 className="mt-8 text-lg font-medium">Resting orders</h2>
      <ul className="mt-2 divide-y divide-white/5">
        {book.orders.length === 0 ? <li className="py-4 text-sm text-[#8d8d98]">No resting orders.</li> : null}
        {book.orders.map((order) => (
          <li key={order.id} className="flex items-center justify-between gap-3 py-3 text-sm">
            <span>
              {order.side} {order.name} · {formatAsk(order.priceTenths)} · {formatShares(order.remainingMicro)} left
              <span className="block text-[#8d8d98]">{order.title}</span>
            </span>
            <RowAction href="/api/orders/cancel" body={{ id: order.id }} label="Cancel" />
          </li>
        ))}
      </ul>
      <h2 className="mt-8 text-lg font-medium">Combos</h2>
      <ul className="mt-2 space-y-3">
        {book.combos.length === 0 ? <li className="text-sm text-[#8d8d98]">No combos yet.</li> : null}
        {book.combos.map((combo) => (
          <li key={combo.id} className="rounded-2xl border border-white/5 bg-[#16161a] p-4 text-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium">{formatMult(combo.multiplier)} · {combo.makerName}</p>
                <p className="text-[#9a9aa6]">Stake {formatUsd(combo.stakeMicro)} · pays {formatUsd(combo.payoutMicro)} · {combo.status === "cashed_out" ? "Cashed out" : "Open"}</p>
                <ul className="mt-2 text-[#d7d7de]">
                  {combo.legs.map((leg) => (
                    <li key={leg.outcomeId}>{leg.title} · {leg.name}</li>
                  ))}
                </ul>
              </div>
              {combo.status === "open" ? <RowAction href="/api/combos/cashout" body={{ id: combo.id }} label="Cash out" /> : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/5 bg-[#16161a] p-4">
      <p className="text-xs text-[#9a9aa6]">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}
