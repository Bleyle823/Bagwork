"use client";

import { useState } from "react";
import { grossLock, worstCaseLoss } from "@/lib/collateral";
import { formatUsd } from "@/lib/money";

const usd = (n: number) => n * 1_000_000;

const together = [
  { id: "above", loss: usd(180), legs: [{ questionId: "btc", outcomeId: "above" }] },
  { id: "below", loss: usd(180), legs: [{ questionId: "btc", outcomeId: "below" }] },
];

const apart = [
  { id: "above", loss: usd(180), legs: [{ questionId: "btc", outcomeId: "above" }] },
  { id: "lakers", loss: usd(180), legs: [{ questionId: "lakers", outcomeId: "yes" }] },
];

export function CollateralDemo() {
  const [same, setSame] = useState(true);
  const book = same ? together : apart;
  const worst = worstCaseLoss(book);
  const gross = grossLock(book);

  return (
    <div className="mt-8 max-w-md">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setSame(true)}
          className={`rounded-full px-3 py-1.5 text-sm ${same ? "bg-white text-black" : "bg-white/5 text-[#c8c8d0]"}`}
        >
          Can&apos;t both win
        </button>
        <button
          type="button"
          onClick={() => setSame(false)}
          className={`rounded-full px-3 py-1.5 text-sm ${!same ? "bg-white text-black" : "bg-white/5 text-[#c8c8d0]"}`}
        >
          Different markets
        </button>
      </div>
      <p className="mt-4 text-sm text-[#b7b7c2]">
        Locked separately {formatUsd(gross, 0)}. Locked on the worst case {formatUsd(worst.loss, 0)}.
        {same ? " The same $180 backs both combos." : " Both can win, so both stay locked."}
      </p>
    </div>
  );
}
