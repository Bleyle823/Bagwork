"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatAsk, formatShares, formatUsd } from "@/lib/money";
import type { QuestionView } from "@/lib/types";
import { Crest } from "./bits";
import { useAuth, useCombo } from "./state";

function american(tenths: number) {
  const p = Math.min(0.99, Math.max(0.01, tenths / 1000));
  if (p >= 0.5) return `-${Math.round((p / (1 - p)) * 100)}`;
  return `+${Math.round(((1 - p) / p) * 100)}`;
}

export function Ticket({
  question,
  signedIn,
  cashMicro,
  initialOutcomeId,
}: {
  question: QuestionView;
  signedIn: boolean;
  cashMicro: number;
  initialOutcomeId?: string;
}) {
  const router = useRouter();
  const openAuth = useAuth();
  const combo = useCombo();
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [mode, setMode] = useState<"market" | "limit">("market");
  const fallbackId = question.outcomes.find((outcome) => outcome.name !== "Draw" && outcome.name !== "Field")?.id ?? question.outcomes[0].id;
  const [trackedOutcome, setTrackedOutcome] = useState(initialOutcomeId);
  const [overrideId, setOverrideId] = useState<string | undefined>(undefined);
  if (trackedOutcome !== initialOutcomeId) {
    setTrackedOutcome(initialOutcomeId);
    setOverrideId(undefined);
  }
  const outcomeId = overrideId ?? initialOutcomeId ?? fallbackId;
  const [odds, setOdds] = useState<"cents" | "us">("cents");
  const [amount, setAmount] = useState("0");
  const [limit, setLimit] = useState("50");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [deposit, setDeposit] = useState(false);

  const outcome = question.outcomes.find((item) => item.id === outcomeId) ?? question.outcomes[0];
  const paired = question.outcomes.length === 2;
  function showPrice(tenths: number) {
    return odds === "us" ? american(tenths) : formatAsk(tenths);
  }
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

  const choices = paired ? question.outcomes : [outcome];

  return (
    <aside aria-label="Trade" className="rounded-2xl bg-[#272727] p-4 lg:sticky lg:top-24">
      <div className="mb-3 flex items-center gap-2">
        <Crest badge={outcome.badge} color={outcome.color} image={outcome.imageUrl} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-[#9a9aa6]">{question.title}</p>
          <p className="truncate text-sm font-medium">{outcome.name}</p>
        </div>
        <div className="flex rounded-lg bg-black/40 p-0.5 text-xs" role="group" aria-label="Odds">
          <button type="button" aria-pressed={odds === "cents"} onClick={() => setOdds("cents")} className={`rounded-md px-2 py-1 ${odds === "cents" ? "bg-[#2c2c32]" : "text-[#9a9aa6]"}`}>
            ¢
          </button>
          <button type="button" aria-pressed={odds === "us"} onClick={() => setOdds("us")} className={`rounded-md px-2 py-1 ${odds === "us" ? "bg-[#2c2c32]" : "text-[#9a9aa6]"}`}>
            US
          </button>
        </div>
      </div>
      <div className="mb-3 flex items-center justify-between text-sm">
        <div className="flex gap-3" role="group" aria-label="Buy or sell">
          {(["buy", "sell"] as const).map((item) => (
            <button key={item} type="button" aria-pressed={side === item} onClick={() => setSide(item)} className={`capitalize ${side === item ? "border-b-2 border-white pb-1 text-white" : "pb-1 text-[#8d8d98]"}`}>
              {item}
            </button>
          ))}
        </div>
        <select value={mode} onChange={(event) => setMode(event.target.value as "market" | "limit")} aria-label="Order type" className="bg-transparent text-sm">
          <option value="market">Market</option>
          <option value="limit">Limit</option>
        </select>
      </div>
      <div className={`grid gap-2 ${paired ? "grid-cols-2" : "grid-cols-1"}`}>
        {choices.map((item) => {
          const quote = side === "buy" ? item.priceTenths : Math.max(1, item.priceTenths - 10);
          const selected = outcomeId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={selected}
              onClick={() => setOverrideId(item.id)}
              className={`rounded-xl px-3 py-3 text-sm font-medium ${selected ? "bg-white text-black" : "bg-[#2a2a30] text-[#d7d7de]"}`}
            >
              {item.name} {showPrice(quote)}
            </button>
          );
        })}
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
      <button type="button" disabled={pending} onClick={trade} className="mt-4 w-full rounded-xl bg-[#f6600a] py-3 font-medium text-white disabled:opacity-60">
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
        className="mt-3 w-full py-2 text-sm text-[#c4b6ff]"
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
