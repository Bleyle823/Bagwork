"use client";

import { useState } from "react";
import { PositionChart } from "./chart";
import { formatUsd } from "@/lib/money";

export type FeedRow = {
  id: string;
  name: string;
  action: string;
  when: string;
  title: string;
  pnlMicro: number;
};

export function SocialFeed({
  rows,
  leaders,
  prize,
}: {
  rows: FeedRow[];
  leaders: { name: string; pnlMicro: number }[];
  prize: string;
}) {
  const [selected, setSelected] = useState<FeedRow | null>(null);
  const [following, setFollowing] = useState(false);
  const [showBoard, setShowBoard] = useState(false);

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-6 lg:grid-cols-[1fr_320px]">
      <section>
        <h1 className="text-lg font-medium">Feed</h1>
        <ul className="mt-4 divide-y divide-white/5">
          {rows.length === 0 ? <li className="py-8 text-sm text-[#8d8d98]">Trades from the book show up here.</li> : null}
          {rows.map((row) => (
            <li key={row.id}>
              <button type="button" onClick={() => setSelected(row)} className="flex w-full items-center gap-3 py-3 text-left">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[#2a2a30] text-xs">{row.name.slice(0, 2).toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm"><span className="font-medium">{row.name}</span> <span className="text-[#9a9aa6]">{row.action}</span> <span className="text-[#6f6f78]">{row.when}</span></span>
                  <span className="block truncate text-sm text-[#d7d7de]">{row.title}</span>
                </span>
                <span className={row.pnlMicro < 0 ? "text-sm text-[#ff8d97]" : "text-sm text-[#8ee0b0]"}>{formatUsd(row.pnlMicro)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <aside className="space-y-4">
        <button type="button" onClick={() => setShowBoard((value) => !value)} className="block w-full rounded-2xl border border-white/10 bg-gradient-to-br from-[#3a2a22] to-[#1c1c20] p-4 text-left">
          <p className="text-sm text-[#f5c16c]">Weekly Leaderboard</p>
          <p className="mt-2 text-2xl font-semibold">{prize} <span className="text-base font-normal text-[#d7d7de]">prize pool</span></p>
          <p className="mt-1 text-xs text-[#9a9aa6]">Click to open the board</p>
        </button>
        {showBoard ? (
          <ol className="rounded-2xl border border-white/10 bg-[#1c1c20] p-4">
            {leaders.length === 0 ? <li className="text-sm text-[#8d8d98]">No ranked traders yet.</li> : null}
            {leaders.map((leader, index) => (
              <li key={leader.name} className="flex items-center justify-between py-2 text-sm">
                <span className="w-8 text-[#8d8d98]">{index + 1}</span>
                <span className="flex-1">{leader.name}</span>
                <span className={leader.pnlMicro < 0 ? "text-[#ff8d97]" : "text-[#8ee0b0]"}>{formatUsd(leader.pnlMicro)}</span>
              </li>
            ))}
          </ol>
        ) : null}
      </aside>
      {selected ? (
        <div className="fixed inset-0 z-40 flex items-start justify-center bg-black/50 px-4 pt-24" role="dialog" aria-label="Profile">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#2a2a2e] p-4">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-[#3a3a42] text-sm">{selected.name.slice(0, 2).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{selected.name}</p>
                <p className="truncate text-sm text-[#c8c8d0]">{selected.title}</p>
              </div>
              <button type="button" onClick={() => setFollowing((value) => !value)} className="rounded-full bg-[#3a3a42] px-3 py-1 text-sm">{following ? "Following" : "Follow"}</button>
              <button type="button" onClick={() => setSelected(null)} aria-label="Close" className="text-[#c8c8d0]">×</button>
            </div>
            <div className="mt-4 flex items-start justify-between">
              <div>
                <p className="text-xs text-[#9a9aa6]">P&L</p>
                <p className="text-3xl font-semibold">{formatUsd(selected.pnlMicro)}</p>
                <p className="text-xs text-[#8d8d98]">held as it settled</p>
              </div>
              <span className="rounded-full bg-[#3a3a42] px-2 py-1 text-xs text-[#d7d7de]">1D</span>
            </div>
            <div className="mt-3 h-40">
              <PositionChart points={selected.pnlMicro < 0 ? [820, 820, 640, 640, 280, 280, 120] : [180, 180, 360, 360, 520, 520, 740]} />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
