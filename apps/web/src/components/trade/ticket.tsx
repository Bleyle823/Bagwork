"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatAsk, formatShares, formatUsd } from "@/lib/money";
import type { QuestionView } from "@/lib/types";
import { useAuth, useCombo } from "./state";

export function Ticket({
  question,
  signedIn,
  cashMicro,
}: {
  question: QuestionView;
  signedIn: boolean;
  cashMicro: number;
}) {
  const router = useRouter();
  const openAuth = useAuth();
  const combo = useCombo();
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [mode, setMode] = useState<"market" | "limit">("market");
  const [outcomeId, setOutcomeId] = useState(question.outcomes.find((outcome) => outcome.name !== "Draw")?.id ?? question.outcomes[0].id);
  const [amount, setAmount] = useState("0");
  const [limit, setLimit] = useState("50");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [deposit, setDeposit] = useState(false);

  const outcome = question.outcomes.find((item) => item.id === outcomeId) ?? question.outcomes[0];
  const price = side === "buy" ? outcome.priceTenths : Math.max(1, outcome.priceTenths - 10);
  const dollars = Number(amount);
  const shares = Number.isFinite(dollars) && dollars > 0 ? (dollars * 1000) / price : 0;

  async function trade() {
    if (!signedIn) {
      openAuth();
      return;
    }
    if (!Number.isFinite(dollars) || dollars < 1) {
      setMessage("Enter at least $1.");
      return;
    }
    setPending(true);
    setMessage(null);
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        outcomeId,
        side,
        mode,
        amountUsd: dollars,
        priceCents: mode === "limit" ? Number(limit) : undefined,
      }),
    });
    const body = await response.json();
    setPending(false);
    if (!response.ok) {
      setMessage(body.error ?? "Order failed.");
      if (String(body.error).includes("Not enough")) setDeposit(true);
      return;
    }
    setMessage(body.rested ? "Order is resting on the book." : `${side === "buy" ? "Bought" : "Sold"} ${body.outcomeName} at ${(body.avgPrice / 10).toFixed(1)}c`);
    router.refresh();
  }

  async function addCash(value: number) {
    const response = await fetch("/api/deposit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ amountUsd: value }),
    });
    const body = await response.json();
    if (!response.ok) {
      setMessage(body.error);
      return;
    }
    setDeposit(false);
    setMessage("Test USDC added.");
    router.refresh();
  }

  const cost = Number.isFinite(dollars) ? dollars : 0;
  const short = signedIn && cost > cashMicro / 1_000_000;

  return (
    <aside className="rounded-2xl border border-white/5 bg-[#16161a] p-4">
      <div className="mb-3 flex items-center justify-between text-sm">
        <div className="flex rounded-full bg-black/30 p-1">
          {(["buy", "sell"] as const).map((item) => (
            <button key={item} type="button" onClick={() => setSide(item)} className={`rounded-full px-4 py-1 capitalize ${side === item ? "bg-white text-black" : "text-[#c8c8d0]"}`}>
              {item}
            </button>
          ))}
        </div>
        <select value={mode} onChange={(event) => setMode(event.target.value as "market" | "limit")} aria-label="Order type" className="bg-transparent text-sm">
          <option value="market">Market</option>
          <option value="limit">Limit</option>
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {question.outcomes.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setOutcomeId(item.id)}
            className={`rounded-xl px-3 py-3 text-left text-sm ${outcomeId === item.id ? "bg-white text-black" : "bg-[#2a2a30]"}`}
          >
            <span className="block">{item.name}</span>
            <span className="font-medium">{formatAsk(side === "buy" ? item.priceTenths : Math.max(1, item.priceTenths - 10))}</span>
          </button>
        ))}
      </div>
      {mode === "limit" ? (
        <label className="mt-3 block text-xs text-[#9a9aa6]">
          Limit price, cents
          <input value={limit} onChange={(event) => setLimit(event.target.value)} inputMode="decimal" className="mt-1 w-full rounded-xl bg-black/30 px-3 py-2 text-base text-white" />
        </label>
      ) : null}
      <div className="mt-4 flex items-end justify-between">
        <span className="text-sm text-[#9a9aa6]">Amount</span>
        <input aria-label="Amount in dollars" value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" className="w-28 bg-transparent text-right text-3xl outline-none" />
      </div>
      <p className="text-right text-xs text-[#8d8d98]">Cash {formatUsd(cashMicro)}</p>
      <div className="mt-3 flex gap-2">
        {[5, 25, 100].map((step) => (
          <button key={step} type="button" onClick={() => setAmount(String((Number(amount) || 0) + step))} className="flex-1 rounded-full bg-[#2a2a30] py-1.5 text-sm">
            +${step}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setAmount((cashMicro / 1_000_000).toFixed(2))}
          className="flex-1 rounded-full bg-[#2a2a30] py-1.5 text-sm"
        >
          Max
        </button>
      </div>
      <div className="mt-4 flex items-end justify-between">
        <span className="text-sm text-[#9a9aa6]">{side === "buy" ? "To win" : "You receive"}</span>
        <span className="text-3xl font-semibold text-[#3dd68c]">{formatUsd(Math.round(shares * 1_000_000))}</span>
      </div>
      <p className="text-right text-xs text-[#8d8d98]">{formatShares(Math.round(shares * 1_000_000))} shares</p>
      {message ? <p className="mt-3 text-sm text-[#d7d7de]">{message}</p> : null}
      <button type="button" disabled={pending} onClick={trade} className="mt-4 w-full rounded-full bg-[#ff5a1f] py-3 font-medium text-white disabled:opacity-60">
        {!signedIn ? "Sign in to trade" : short ? `Deposit ${formatUsd(Math.max(0, Math.round((cost - cashMicro / 1_000_000) * 1_000_000)))}` : pending ? "Sending…" : `${side === "buy" ? "Buy" : "Sell"} ${outcome.name}`}
      </button>
      {deposit ? (
        <div className="mt-3 rounded-xl bg-black/30 p-3 text-sm">
          <p>Add test USDC. This does not take a card or a mainnet transfer.</p>
          <div className="mt-2 flex gap-2">
            {[25, 100, 1000].map((value) => (
              <button key={value} type="button" onClick={() => addCash(value)} className="rounded-full bg-white/10 px-3 py-1">
                ${value}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <button
        type="button"
        className="mt-3 w-full rounded-full border border-dashed border-[#7c6bff] py-3 text-sm"
        onClick={() => {
          combo.add({
            questionId: question.id,
            outcomeId: outcome.id,
            title: question.title,
            name: outcome.name,
            priceTenths: outcome.priceTenths,
            color: outcome.color,
            badge: outcome.badge,
            side: "yes",
          });
          router.push("/combo");
        }}
      >
        Build a Combo
      </button>
    </aside>
  );
}
