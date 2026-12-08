"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PnlChart } from "./chart";
import { Crest, LegTimeline } from "./bits";
import { DepositDialog } from "./deposit";
import { StatHeader, signedTone } from "./stat-header";
import { WithdrawDialog } from "./withdraw";
import { useWalletSigner } from "./appkit-bus";
import { useSendTx } from "./send-chain";
import { explorerTx } from "@/lib/explorer";
import { formatUsd, formatVol } from "@/lib/money";
import { notifySessionUpdated } from "@/lib/session-sync";

type Row = {
  id: string;
  href?: string;
  title?: string;
  name?: string;
  value?: number;
  stake?: number;
  label?: string;
  status?: string;
  detail?: string;
  cashable?: boolean;
  imageUrl?: string | null;
  badge?: string;
  color?: string;
  priceTenths?: number;
  legs?: { title?: string; name: string; priceTenths: number; color: string; badge: string; imageUrl?: string | null }[];
  lockSignature?: string | null;
  settleSignature?: string | null;
};

const ranges = ["1D", "1W", "1M", "ALL"] as const;

function RowBody({ row }: { row: Row }) {
  const lines = row.detail?.split("\n").filter(Boolean) ?? [];
  if (row.legs && row.legs.length > 0) {
    return (
      <span className="min-w-0 flex-1">
        <LegTimeline legs={row.legs} />
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-3">
      {row.badge ? <Crest badge={row.badge} color={row.color || "#2a2a30"} image={row.imageUrl} /> : null}
      <span>
      {row.href ? (
        <Link href={row.href}>
          <span className="block">{row.title}</span>
          <span className="text-[#8d8d98]">{row.name}</span>
        </Link>
      ) : (
        <span>
          <span className="block">{row.title ?? row.label}</span>
          {row.name || row.status ? <span className="text-[#8d8d98]">{row.name ?? row.status}</span> : null}
        </span>
      )}
      {lines.length ? (
        <ul className="mt-1 space-y-0.5 text-xs text-[#8d8d98]">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {row.lockSignature && explorerTx(row.lockSignature) ? (
        <a href={explorerTx(row.lockSignature)!} target="_blank" rel="noreferrer" className="mr-2 text-xs text-[#c4b6ff]">
          opened
        </a>
      ) : null}
      {row.settleSignature && explorerTx(row.settleSignature) ? (
        <a href={explorerTx(row.settleSignature)!} target="_blank" rel="noreferrer" className="text-xs text-[#c4b6ff]">
          paid
        </a>
      ) : null}
      </span>
    </span>
  );
}

export function PortfolioDesk({
  signedIn,
  name = "Portfolio",
  cash,
  positionsValue,
  openStake = 0,
  volumeMicro = 0,
  positions,
  orders,
  history,
  pnlMicro = 0,
  pnlSeries = [],
}: {
  signedIn: boolean;
  name?: string;
  cash: number;
  positionsValue: number;
  openStake?: number;
  volumeMicro?: number;
  positions: Row[];
  orders: Row[];
  history: Row[];
  pnlMicro?: number;
  pnlSeries?: number[];
}) {
  const router = useRouter();
  const sendTx = useSendTx();
  const { canSign, ensure } = useWalletSigner();
  const [range, setRange] = useState<(typeof ranges)[number]>("1M");
  const [tab, setTab] = useState<"Positions" | "Orders" | "History" | "Rewards">("Positions");
  const [openOnly, setOpenOnly] = useState(true);
  const [deposit, setDeposit] = useState(false);
  const [withdraw, setWithdraw] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const pnl = pnlSeries.length ? pnlMicro : history.reduce((sum, row) => sum + (row.value ?? 0), 0);
  const rows =
    tab === "Orders" ? orders : tab === "History" ? history : tab === "Rewards" ? [] : openOnly ? positions : history;
  const visible = rows;
  const emptyCopy = !signedIn
    ? "Sign in to see positions"
    : tab === "Orders"
      ? "No working orders"
      : tab === "History"
        ? "No closed bets"
        : openOnly
          ? "No open positions"
          : "No closed positions";

  async function cashOut(id: string) {
    setBusyId(id);
    setMessage(null);
    try {
      if (!canSign) {
        setMessage("Connect with Reown (Google or Phantom) to sign.");
        await ensure();
      }
      const response = await fetch("/api/combos/cashout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id }),
      });
      let body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "No bid.");
      if (!body.transaction) throw new Error("Sign the cash-out in your wallet.");
      setMessage("Sign the cash-out in your wallet.");
      const signature = await sendTx(body.transaction);
      const confirm = await fetch("/api/combos/cashout/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, signature }),
      });
      body = await confirm.json().catch(() => ({}));
      if (!confirm.ok) throw new Error(body.error ?? "Cash-out landed but Bagwork could not record it.");
      const href = explorerTx(body.signature);
      setMessage(
        href
          ? `Cashed out. The bid is in your vault cash — use Withdraw to send it to your wallet.`
          : `Cashed out for ${formatUsd(Number(body.bidMicro ?? 0))}. The bid is in your vault cash — use Withdraw to send it to your wallet.`,
      );
      if (href) window.open(href, "_blank", "noreferrer");
      notifySessionUpdated();
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not cash out.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="relative min-h-[calc(100vh-8rem)]">
      <div className="mx-auto grid max-w-5xl gap-4 px-4 pt-8">
        <StatHeader
          name={name}
          figures={[
            { label: "Cash", value: formatUsd(cash) },
            { label: "Open stake", value: formatUsd(openStake) },
            { label: "PnL", value: formatUsd(pnl), tone: signedTone(pnl) },
            { label: "Volume", value: formatVol(volumeMicro) },
          ]}
        />
        <div className="flex gap-3">
          <button type="button" onClick={() => setDeposit(true)} className="rounded-xl bg-[#7c6bff] px-8 py-2.5 text-sm font-medium text-white">Deposit</button>
          <button type="button" className="rounded-xl bg-[#2a2a30] px-8 py-2.5 text-sm text-[#d7d7de]" onClick={() => setWithdraw(true)}>Withdraw</button>
        </div>
        <section className="rounded-3xl border border-white/10 bg-[#1c1c20] p-5">
          <div className="flex items-center justify-between text-sm">
            <p className="text-[#b7b7c2]">Profit/Loss</p>
            <div className="flex gap-3 text-[#8d8d98]">
              {ranges.map((item) => (
                <button key={item} type="button" onClick={() => setRange(item)} className={item === range ? "text-white" : ""}>{item}</button>
              ))}
            </div>
          </div>
          <p className={`mt-2 text-4xl font-semibold ${pnl < 0 ? "text-[#ff8d97]" : "text-[#43ae53]"}`}>{formatUsd(pnl)}</p>
          <p className="text-sm text-[#8d8d98]">
            {range === "1D" ? "Past day" : range === "1W" ? "Past week" : range === "1M" ? "Past month" : "All time"}
            {" · "}Positions {formatUsd(positionsValue)}
          </p>
          <div className="mt-4 h-16">
            <PnlChart points={pnlSeries.length ? pnlSeries : []} color={pnl < 0 ? "#ff8d97" : "#43ae53"} />
          </div>
        </section>
      </div>
      <div className="mx-auto mt-8 flex max-w-5xl items-center justify-between px-6 text-sm">
        <div className="flex gap-6">
          {(["Positions", "Orders", "History", "Rewards"] as const).map((item) => (
            <button key={item} type="button" onClick={() => setTab(item)} className={tab === item ? "border-b-2 border-white pb-2 text-white" : "pb-2 text-[#8d8d98]"}>{item}</button>
          ))}
        </div>
        {tab === "Positions" ? (
          <div className="flex gap-4 text-[#c8c8d0]">
            <button type="button" onClick={() => setOpenOnly(true)} className={openOnly ? "text-white" : "text-[#8d8d98]"}>
              Open
            </button>
            <button type="button" onClick={() => setOpenOnly(false)} className={!openOnly ? "text-white" : "text-[#8d8d98]"}>
              Closed
            </button>
          </div>
        ) : (
          <span />
        )}
      </div>
      {message ? <p className="mx-auto mt-4 max-w-5xl px-6 text-sm text-[#d7d7de]">{message}</p> : null}
      {tab === "Rewards" ? (
        <div className="mx-auto mt-24 max-w-sm text-center">
          <p className="text-lg font-semibold">No rewards yet</p>
          <p className="mt-2 text-sm text-[#8d8d98]">Markets that pay a rebate list them here. Bagwork does not invent a daily prize.</p>
        </div>
      ) : visible.length === 0 ? (
        <div className="mx-auto mt-24 max-w-sm text-center">
          <p className="text-2xl text-[#7c6bff]">✦</p>
          <p className="mt-4 text-lg font-semibold">{emptyCopy}</p>
          <p className="mt-2 text-sm text-[#8d8d98]">Markets and Combos you trade show up here.</p>
          <Link href="/markets" className="mt-4 inline-block text-sm font-medium text-[#7c6bff]">Browse markets</Link>
        </div>
      ) : (
        <ul className="mx-auto mt-6 max-w-5xl divide-y divide-white/5 px-6">
          {visible.map((row) => (
            <li key={row.id} className="flex items-start justify-between gap-3 py-4 text-sm">
              <RowBody row={row} />
              <span className="flex shrink-0 flex-col items-end gap-2">
                {row.stake != null ? <span className="text-xs text-[#8d8d98]">Stake {formatUsd(row.stake)}</span> : null}
                {row.value != null ? (
                  <span className={row.value < 0 ? "text-[#ff8d97]" : "text-[#8ee0b0]"}>
                    {tab === "Positions" && row.cashable ? `To win ${formatUsd(row.value)}` : formatUsd(row.value)}
                  </span>
                ) : null}
                {row.status && tab === "History" ? <span className="text-xs text-[#8d8d98]">{row.status.replaceAll("_", " ")}</span> : null}
                {tab === "Positions" && row.cashable ? (
                  <button type="button" disabled={busyId === row.id} onClick={() => void cashOut(row.id)} className="rounded-full bg-[#2a2a30] px-3 py-1 text-xs text-white disabled:opacity-60">
                    {busyId === row.id ? "Cashing out…" : "Cash out"}
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      <footer className="mx-auto mt-24 flex max-w-5xl items-center justify-end gap-4 border-t border-dotted border-white/20 px-6 pb-8 pt-4 text-xs text-[#8d8d98]">
        <Link href="/about">About</Link>
        <Link href="/docs">Terms</Link>
        <Link href="/docs">Privacy</Link>
      </footer>
      <DepositDialog open={deposit} onClose={() => setDeposit(false)} />
      <WithdrawDialog open={withdraw} onClose={() => setWithdraw(false)} cashMicro={cash} />
    </div>
  );
}
