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
  const [followed, setFollowed] = useState<string[]>([]);
  const [pane, setPane] = useState<"feed" | "board">("feed");
  const [who, setWho] = useState<"everyone" | "following">("everyone");

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <nav aria-label="Social" className="flex items-baseline gap-3">
        <button type="button" onClick={() => setPane("feed")} className={`text-2xl font-semibold ${pane === "feed" ? "text-white" : "text-[#6f6f78]"}`}>
          Feed
        </button>
        <button type="button" onClick={() => setPane("board")} className={`text-2xl font-semibold ${pane === "board" ? "text-white" : "text-[#6f6f78]"}`}>
          Leaderboard
        </button>
      </nav>
      {pane === "board" ? (
        <section className="mt-6">
          <p className="text-sm text-[#f5c16c]">Weekly prize {prize}</p>
          <ol className="mt-3">
            {leaders.length === 0 ? <li className="py-6 text-sm text-[#8d8d98]">No ranked traders yet.</li> : null}
            {leaders.map((leader, index) => (
              <li key={leader.name} className="flex items-center gap-3 border-b border-white/[0.06] py-3 text-sm">
                <span className="w-6 text-[#8d8d98]">{index + 1}</span>
                <span className="grid h-8 w-8 place-items-center rounded-full bg-[#2a2a30] text-xs">{leader.name.slice(0, 2).toUpperCase()}</span>
                <span className="flex-1">{leader.name}</span>
                <span className={leader.pnlMicro < 0 ? "text-[#ff8d97]" : "text-[#8ee0b0]"}>{formatUsd(leader.pnlMicro)}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <section>
          <div className="mt-4 flex gap-4 border-b border-white/[0.06] text-sm" role="group" aria-label="Whose trades">
            <button type="button" onClick={() => setWho("everyone")} className={who === "everyone" ? "border-b-2 border-white pb-2" : "pb-2 text-[#9a9aa6]"}>
              Everyone
            </button>
            <button type="button" onClick={() => setWho("following")} className={who === "following" ? "border-b-2 border-white pb-2" : "pb-2 text-[#9a9aa6]"}>
              Following
            </button>
          </div>
          {who === "following" && followed.length === 0 ? (
            <p className="py-8 text-sm text-[#8d8d98]">Follow a trader from a trade to see them here. Follows stay on this page.</p>
          ) : (
            <ul>
              {(who === "following" ? rows.filter((row) => followed.includes(row.name)) : rows).length === 0 ? <li className="py-8 text-sm text-[#8d8d98]">Trades from the book show up here.</li> : null}
              {(who === "following" ? rows.filter((row) => followed.includes(row.name)) : rows).map((row) => (
                <li key={row.id} className="border-b border-white/[0.04] py-3">
                  <button type="button" onClick={() => setSelected(row)} className="flex w-full items-start gap-3 text-left">
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-[#2a2a30] text-xs">{row.name.slice(0, 2).toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm">
                        <span className="font-medium">{row.name}</span> <span className="text-[#9a9aa6]">{row.action}</span> <span className="text-[#6f6f78]">{row.when}</span>
                      </span>
                      <span className="block truncate text-sm text-[#d7d7de]">{row.title}</span>
                    </span>
                    <span className="text-sm">{formatUsd(Math.abs(row.pnlMicro))}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {selected ? (
        <div className="fixed inset-0 z-40 flex items-start justify-center bg-black/50 px-4 pt-24" role="dialog" aria-label="Profile">
          <div className="w-full max-w-md rounded-2xl bg-[#2a2a2e] p-4">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-[#3a3a42] text-sm">{selected.name.slice(0, 2).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{selected.name}</p>
                <p className="truncate text-sm text-[#c8c8d0]">{selected.title}</p>
              </div>
              <button type="button" onClick={() => setFollowed((current) => current.includes(selected.name) ? current.filter((name) => name !== selected.name) : [...current, selected.name])} className="rounded-full bg-[#3a3a42] px-3 py-1 text-sm">{followed.includes(selected.name) ? "Following" : "Follow"}</button>
              <button type="button" onClick={() => setSelected(null)} aria-label="Close" className="text-[#c8c8d0]">×</button>
            </div>
            <div className="mt-4 flex items-end justify-between">
              <div>
                <p className="text-xs text-[#8e8e98]">P&L</p>
                <p className={`text-[32px] font-semibold leading-9 ${selected.pnlMicro < 0 ? "text-[#ff8d97]" : "text-[#43ae53]"}`}>{formatUsd(selected.pnlMicro)}</p>
                <p className="text-xs text-[#8e8e98]">held as it settled</p>
              </div>
              <span className="rounded-full bg-[#3a3a42] px-2 py-1 text-xs">1D</span>
            </div>
            <div className="mt-3 h-32 rounded-xl bg-[#1c1c20] p-2">
              <PositionChart points={selected.pnlMicro < 0 ? [820, 820, 640, 640, 280, 280, 120] : [180, 180, 360, 360, 520, 520, 740]} />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
