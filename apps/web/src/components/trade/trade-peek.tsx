"use client";

import { useState } from "react";
import { PositionChart } from "./chart";
import { formatAsk, formatUsd } from "@/lib/money";

export function TradePeek({
  name,
  action,
  when,
  title,
  notionalMicro,
  priceTenths,
}: {
  name: string;
  action: string;
  when: string;
  title: string;
  notionalMicro: number;
  priceTenths: number;
}) {
  const [open, setOpen] = useState(false);
  const pnl = action === "sold" ? notionalMicro : -notionalMicro;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="min-w-0 flex-1 text-left">
        <p className="text-sm">
          <span className="font-medium">{name}</span> <span className="text-[#9a9aa6]">{action}</span>{" "}
          <span className="text-[#6f6f78]">{when}</span>
        </p>
        <p className="truncate text-sm text-[#d7d7de]">{title}</p>
        <p className="text-xs text-[#8d8d98]">
          {formatUsd(notionalMicro)} at {formatAsk(priceTenths)}
        </p>
      </button>
      {open ? (
        <div className="fixed inset-0 z-40 flex items-start justify-center bg-black/50 px-4 pt-24" role="dialog" aria-label="Position">
          <div className="w-full max-w-md rounded-2xl bg-[#2a2a2e] p-4">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-[#3a3a42] text-sm">{name.slice(0, 2).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{name}</p>
                <p className="truncate text-sm text-[#c8c8d0]">{title}</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="text-[#c8c8d0]">
                ×
              </button>
            </div>
            <div className="mt-4 flex items-end justify-between">
              <div>
                <p className="text-xs text-[#8e8e98]">P&L</p>
                <p className={`text-[32px] font-semibold leading-9 ${pnl < 0 ? "text-[#ff8d97]" : "text-[#43ae53]"}`}>{formatUsd(pnl)}</p>
                <p className="text-xs text-[#8e8e98]">held as it settled</p>
              </div>
              <span className="rounded-full bg-[#3a3a42] px-2 py-1 text-xs">1D</span>
            </div>
            <div className="mt-3 h-32 rounded-xl bg-[#1c1c20] p-2">
              <PositionChart points={pnl < 0 ? [820, 820, 640, 640, 280, 280, 120] : [180, 180, 360, 360, 520, 520, 740]} />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
