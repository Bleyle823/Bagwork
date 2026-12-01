"use client";

import Link from "next/link";
import { useState } from "react";
import { PnlChart } from "./chart";
import { DepositDialog } from "./deposit";
import { formatUsd } from "@/lib/money";

type Row = { id: string; href?: string; title?: string; name?: string; value?: number; label?: string };

const ranges = ["1D", "1W", "1M", "ALL"] as const;

export function PortfolioDesk({
  signedIn,
  cash,
  positionsValue,
  positions,
  orders,
  history,
  pnlMicro = 0,
  pnlSeries = [],
}: {
  signedIn: boolean;
  cash: number;
  positionsValue: number;
  positions: Row[];
  orders: Row[];
  history: Row[];
  pnlMicro?: number;
  pnlSeries?: number[];
}) {
  const [range, setRange] = useState<(typeof ranges)[number]>("1M");
  const [tab, setTab] = useState<"Positions" | "Orders" | "History" | "Rewards">("Positions");
  const [openOnly, setOpenOnly] = useState(true);
  const [deposit, setDeposit] = useState(false);
  const rows = tab === "Orders" ? orders : tab === "History" ? history : tab === "Rewards" ? [] : positions;
  const visible = openOnly ? rows : rows;

  return (
    <div className="relative min-h-[calc(100vh-8rem)]">
      <div className="mx-auto grid max-w-5xl gap-4 px-4 pt-8 md:grid-cols-2">
        <section className="rounded-3xl border border-white/10 bg-[#1c1c20] p-5">
          <p className="text-sm text-[#b7b7c2]">Portfolio</p>
          <p className="mt-2 text-4xl font-semibold tracking-tight">{formatUsd(cash + positionsValue)}</p>
          <div className="mt-6 flex justify-between text-sm text-[#b7b7c2]">
            <div>Cash<p className="mt-1 text-base text-white">{formatUsd(cash)}</p></div>
            <div className="text-right">Positions<p className="mt-1 text-base text-white">{formatUsd(positionsValue)}</p></div>
          </div>
          <div className="mt-6 flex gap-3">
            <button type="button" onClick={() => setDeposit(true)} className="rounded-xl bg-[#ff5a1f] px-8 py-2.5 text-sm font-medium text-white">Deposit</button>
            <button type="button" className="rounded-xl bg-[#2a2a30] px-8 py-2.5 text-sm text-[#d7d7de]" onClick={() => setDeposit(true)}>Withdraw</button>
          </div>
        </section>
        <section className="rounded-3xl border border-white/10 bg-[#1c1c20] p-5">
          <div className="flex items-center justify-between text-sm">
            <p className="text-[#b7b7c2]">Profit/Loss</p>
            <div className="flex gap-3 text-[#8d8d98]">
              {ranges.map((item) => (
                <button key={item} type="button" onClick={() => setRange(item)} className={item === range ? "text-white" : ""}>{item}</button>
              ))}
            </div>
          </div>
          <p className="mt-2 text-4xl font-semibold">{formatUsd(pnlSeries.length ? pnlMicro : history.reduce((sum, row) => sum + (row.value ?? 0), 0))}</p>
          <p className="text-sm text-[#8d8d98]">
            {range === "1D" ? "Past day" : range === "1W" ? "Past week" : range === "1M" ? "Past month" : "All time"}
          </p>
          <div className="mt-4 h-16">
            <PnlChart points={pnlSeries.length ? pnlSeries : []} />
          </div>
        </section>
      </div>
      <div className="mx-auto mt-8 flex max-w-5xl items-center justify-between px-6 text-sm">
        <div className="flex gap-6">
          {(["Positions", "Orders", "History", "Rewards"] as const).map((item) => (
            <button key={item} type="button" onClick={() => setTab(item)} className={tab === item ? "border-b-2 border-white pb-2 text-white" : "pb-2 text-[#8d8d98]"}>{item}</button>
          ))}
        </div>
        <div className="flex gap-4 text-[#c8c8d0]">
          <button type="button" onClick={() => setOpenOnly(true)} className={openOnly ? "text-white" : "text-[#8d8d98]"}>Open</button>
          <button type="button" onClick={() => setOpenOnly(false)} className={!openOnly ? "text-white" : "text-[#8d8d98]"}>Closed</button>
        </div>
      </div>
      {visible.length === 0 ? (
        <div className="mx-auto mt-24 max-w-sm text-center">
          <p className="text-2xl text-[#ff5a1f]">✦</p>
          <p className="mt-4 text-lg font-semibold">{signedIn ? "No open positions" : "Sign in to see positions"}</p>
          <p className="mt-2 text-sm text-[#8d8d98]">Markets and Combos you trade show up here.</p>
          <Link href="/markets" className="mt-4 inline-block text-sm font-medium text-[#ff5a1f]">Browse markets</Link>
        </div>
      ) : (
        <ul className="mx-auto mt-6 max-w-5xl divide-y divide-white/5 px-6">
          {visible.map((row) => (
            <li key={row.id} className="flex items-center justify-between py-4 text-sm">
              {row.href ? <Link href={row.href}><span className="block">{row.title}</span><span className="text-[#8d8d98]">{row.name}</span></Link> : <span>{row.label ?? row.title}</span>}
              {row.value != null ? <span className={row.value < 0 ? "text-[#ff8d97]" : "text-[#8ee0b0]"}>{formatUsd(row.value)}</span> : null}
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
    </div>
  );
}
