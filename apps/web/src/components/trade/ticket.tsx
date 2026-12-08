"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatQuote, formatUsd } from "@/lib/money";
import { useOdds } from "./odds-pref";
import { requestQuotes } from "@/lib/quotes";
import type { QuestionView } from "@/lib/types";
import { BetSuccess, Crest } from "./bits";
import { comboConflict, slipFromQuestion, venueLabel } from "@/lib/parlay";
import { useCombo } from "./state";
import { useWalletSigner } from "./appkit-bus";
import { placeAndLock } from "./lock-flow";
import { useSendTx } from "./send-chain";
import { notifySessionUpdated } from "@/lib/session-sync";

function complement(tenths: number) {
  return Math.min(999, Math.max(1, 1000 - tenths));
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
  const combo = useCombo();
  const sendTx = useSendTx();
  const { canSign } = useWalletSigner();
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
  const [odds, setOdds] = useOdds();
  const [pole, setPole] = useState<"yes" | "no">("yes");
  const [amount, setAmount] = useState("0");
  const [limit, setLimit] = useState("50");
  const [message, setMessage] = useState<string | null>(null);
  const [deposit, setDeposit] = useState(false);
  const [pending, setPending] = useState(false);
  const [quote, setQuote] = useState<{
    maker: string;
    payoutMicro: number;
    multiplier: number;
    feeMicro: number;
    requestId?: string;
  } | null>(null);
  const [receipt, setReceipt] = useState<{ detail: string; signature: string | null } | null>(null);
  const preparedLock = useRef<{ key: string; ready: string | null; pending: Promise<string | null> } | null>(null);

  const outcome = question.outcomes.find((item) => item.id === outcomeId) ?? question.outcomes[0];
  const namedYesNo = question.outcomes.length === 2 && question.outcomes.every((item) => /^(yes|no)$/i.test(item.name));
  const paired = question.outcomes.length === 2 && namedYesNo;
  const yesNo = !namedYesNo;
  function showPrice(tenths: number) {
    return formatQuote(tenths, odds);
  }
  const quoted = pole === "no" ? complement(outcome.priceTenths) : outcome.priceTenths;
  const price = side === "buy" ? quoted : Math.max(1, quoted - 10);
  const dollars = Number(amount);
  const legSide: "yes" | "no" = side === "sell" ? (pole === "yes" ? "no" : "yes") : pole;

  useEffect(() => {
    if (!Number.isFinite(dollars) || dollars < 1 || dollars > 1000) {
      setQuote(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      requestQuotes([{ outcomeId: outcome.id, side: legSide }], dollars, controller.signal)
        .then((body) => {
          const best = body.quotes?.[0];
          if (!best) {
            setQuote(null);
            setMessage(body.error ?? "No quote on this outcome right now. Sign in and try again.");
            return;
          }
          setQuote({
            maker: best.maker,
            payoutMicro: best.payoutMicro,
            multiplier: best.multiplier,
            feeMicro: body.feeMicro ?? 0,
            requestId: body.requestId,
          });
          setMessage(null);
        })
        .catch((error: Error) => {
          if (error.name !== "AbortError") {
            setQuote(null);
            setMessage(error.message);
          }
        });
    }, 180);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [dollars, outcome.id, legSide]);

  useEffect(() => {
    if (mode !== "market" || !signedIn || !quote?.requestId || !Number.isFinite(dollars) || dollars < 1) {
      preparedLock.current = null;
      return;
    }
    const key = `${quote.requestId}:${dollars}:${legSide}:${side}:${pole}`;
    const controller = new AbortController();
    const pending = fetch("/api/orders", {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        outcomeId: outcome.id,
        side,
        pole,
        mode: "market",
        amountUsd: dollars,
        maker: quote.maker,
        requestId: quote.requestId,
      }),
    })
      .then((response) => response.json())
      .then((body) => {
        const transaction = typeof body?.transaction === "string" ? body.transaction : null;
        if (!controller.signal.aborted && preparedLock.current?.key === key) preparedLock.current.ready = transaction;
        return transaction;
      })
      .catch(() => null);
    preparedLock.current = { key, ready: null, pending };
    return () => controller.abort();
  }, [dollars, legSide, mode, outcome.id, pole, quote?.maker, quote?.requestId, side, signedIn]);

  function addLeg() {
    const leg = slipFromQuestion(question, outcome, pole);
    const problem = comboConflict(combo.legs, leg);
    if (problem) {
      setMessage(problem);
      return;
    }
    combo.add(leg);
    router.push("/combo");
  }

  async function addCash(value: number) {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch("/api/deposit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amountUsd: value }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not mint test USDC.");
      if (body.transaction) {
        setMessage("Sign the faucet in your wallet. Test USDC mints to your vault.");
        const signature = await sendTx(body.transaction);
        const confirm = await fetch("/api/deposit/confirm", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ signature }),
        });
        const confirmed = await confirm.json().catch(() => ({}));
        if (!confirm.ok) throw new Error(confirmed.error ?? "Test USDC minted but Bagwork could not record it.");
      }
      setDeposit(false);
      setMessage("Test USDC added.");
      notifySessionUpdated();
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not mint test USDC.");
    } finally {
      setPending(false);
    }
  }

  async function place() {
    if (mode === "limit") {
      setMessage("Limit waits on the Bagwork book. Use market to take a 1-leg quote.");
      return;
    }
    if (!quote || !Number.isFinite(dollars) || dollars < 1) return;
    setPending(true);
    const payload = {
      outcomeId: outcome.id,
      side,
      pole,
      mode: "market" as const,
      amountUsd: dollars,
      maker: quote.maker,
      requestId: quote.requestId,
    };
    const readyKey = `${quote.requestId}:${dollars}:${legSide}:${side}:${pole}`;
    const slot = preparedLock.current?.key === readyKey ? preparedLock.current : null;
    if (!slot?.ready) setMessage("Preparing the lock…");
    const ready = slot?.ready ?? (slot ? await slot.pending : null);
    try {
      if (ready) {
        setMessage("Approve the lock in Reown or your wallet.");
        const signature = await sendTx(ready);
        preparedLock.current = null;
        const confirm = await fetch("/api/combos/confirm", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            legs: [{ outcomeId: outcome.id, side: legSide }],
            stakeUsd: dollars,
            maker: payload.maker,
            signature,
            requestId: payload.requestId,
          }),
        });
        const confirmed = await confirm.json();
        if (!confirm.ok) throw new Error(confirmed.error ?? "Lock landed but Bagwork could not record it.");
        setReceipt({
          signature,
          detail: `${payload.maker} filled. Pays ${formatUsd(confirmed.payoutMicro ?? quote.payoutMicro)} if this outcome wins.`,
        });
        notifySessionUpdated();
        return;
      }
      const result = await placeAndLock({
        canSign,
        signedIn,
        sendTx,
        onStatus: setMessage,
        async refreshQuote() {
          const fresh = await requestQuotes([{ outcomeId: outcome.id, side: legSide }], dollars);
          const best = fresh.quotes?.[0];
          if (!best) throw new Error("No quote on this outcome right now. Try again.");
          payload.maker = best.maker;
          payload.requestId = best.requestId;
          setQuote({
            maker: best.maker,
            payoutMicro: best.payoutMicro,
            multiplier: best.multiplier,
            feeMicro: fresh.feeMicro ?? 0,
            requestId: best.requestId,
          });
        },
        async submit() {
          const response = await fetch("/api/orders", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          });
          const body = await response.json();
          if (!response.ok) throw new Error(body.error ?? "Could not place that bet.");
          return body as { transaction?: string; signature?: string; maker?: string; payoutMicro?: number };
        },
        async confirm(signature, placed) {
          const confirm = await fetch("/api/combos/confirm", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              legs: [{ outcomeId: outcome.id, side: legSide }],
              stakeUsd: dollars,
              maker: payload.maker,
              signature,
              requestId: payload.requestId,
            }),
          });
          const body = await confirm.json();
          if (!confirm.ok) throw new Error(body.error ?? "Lock landed but Bagwork could not record it.");
          return { ...placed, ...body, signature };
        },
      });
      const sig = typeof result.signature === "string" ? result.signature : null;
      setReceipt({
        signature: sig,
        detail: `${result.maker ?? quote.maker} filled. Pays ${formatUsd(result.payoutMicro ?? quote.payoutMicro)} if this outcome wins.`,
      });
      notifySessionUpdated();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not place that bet.");
    } finally {
      setPending(false);
    }
  }

  const choices = paired ? question.outcomes : [outcome];
  const label = yesNo ? (pole === "yes" ? "Yes" : "No") : outcome.name;
  const action = side === "buy" ? "Buy" : "Sell";

  if (receipt) {
    return (
      <aside aria-label="Trade" className="h-fit rounded-2xl bg-[#272727] p-4 lg:sticky lg:top-24 lg:self-start">
        <BetSuccess
          detail={receipt.detail}
          signature={receipt.signature}
          onDone={() => {
            setReceipt(null);
            setAmount("0");
            setMessage(null);
            router.refresh();
          }}
        />
      </aside>
    );
  }

  return (
    <aside aria-label="Trade" className="h-fit rounded-2xl bg-[#272727] p-4 lg:sticky lg:top-24 lg:self-start">
      <div className="mb-3 flex items-center gap-2">
        <Crest badge={outcome.badge} color={outcome.color} image={outcome.imageUrl} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-[#9a9aa6]">{question.title}</p>
          <p className="truncate text-sm font-medium">{outcome.name}</p>
        </div>
        <div className="flex rounded-lg bg-black/40 p-0.5 text-xs" role="group" aria-label="Odds">
          <button type="button" aria-pressed={odds === "us"} onClick={() => setOdds("us")} className={`rounded-md px-2 py-1 ${odds === "us" ? "bg-[#2c2c32]" : "text-[#9a9aa6]"}`}>
            US
          </button>
          <button type="button" aria-pressed={odds === "uk"} onClick={() => setOdds("uk")} className={`rounded-md px-2 py-1 ${odds === "uk" ? "bg-[#2c2c32]" : "text-[#9a9aa6]"}`}>
            UK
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
      <div className={`grid gap-2 ${paired || yesNo ? "grid-cols-2" : "grid-cols-1"}`}>
        {yesNo
          ? (["yes", "no"] as const).map((item) => {
              const tenths = item === "yes" ? outcome.priceTenths : complement(outcome.priceTenths);
              const quotePx = side === "buy" ? tenths : Math.max(1, tenths - 10);
              const selected = pole === item;
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setPole(item)}
                  className={`rounded-xl px-3 py-3 text-sm font-medium ${selected ? "bg-white text-black" : "bg-[#2a2a30] text-[#d7d7de]"}`}
                >
                  {item === "yes" ? "Yes" : "No"} {showPrice(quotePx)}
                </button>
              );
            })
          : choices.map((item) => {
              const quotePx = side === "buy" ? item.priceTenths : Math.max(1, item.priceTenths - 10);
              const selected = outcomeId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setOverrideId(item.id)}
                  className={`rounded-xl px-3 py-3 text-sm font-medium ${selected ? "bg-white text-black" : "bg-[#2a2a30] text-[#d7d7de]"}`}
                >
                  {item.name} {showPrice(quotePx)}
                </button>
              );
            })}
      </div>
      {mode === "limit" ? (
        <label className="mt-3 block text-xs text-[#9a9aa6]">
          Limit price, cents
          <input value={limit} onChange={(event) => setLimit(event.target.value)} inputMode="decimal" className="mt-1 w-full rounded-xl bg-black/30 px-3 py-2 text-base text-white" />
          <span className="mt-1 block">Limit is not live. The Bagwork CLOB is not matching yet. Use market.</span>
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
        <span className="text-sm text-[#9a9aa6]">To win</span>
        <span className="text-3xl font-semibold text-[#3dd68c]">{quote ? formatUsd(quote.payoutMicro) : "—"}</span>
      </div>
      <p className="text-right text-xs text-[#8d8d98]">
        {quote ? `${quote.maker} · ${quote.multiplier.toFixed(2)}x · 1% fee ${formatUsd(quote.feeMicro)}` : `${showPrice(price)} on Polymarket`}
      </p>
      <p className="mt-3 text-xs text-[#9a9aa6]">
        The number on screen is the {venueLabel(question.source)} book. Bagwork fills a 1-leg quote into your vault. It does not send the order to {venueLabel(question.source)} and it does not move this chart.
        {side === "sell" ? " Sell takes the other side (a No quote if you sell Yes)." : ""}
      </p>
      {message ? <p className="mt-3 text-sm text-[#d7d7de]">{message}</p> : null}
      <button
        type="button"
        disabled={pending || mode === "limit" || !quote || dollars < 1 || dollars > 1000}
        onClick={() => void place()}
        className="mt-4 w-full rounded-xl bg-[#7c6bff] py-3 font-medium text-white disabled:opacity-50"
      >
        {pending
          ? canSign
            ? "Approve lock…"
            : "Connect in Reown…"
          : `${action} ${label}${quote ? ` ${formatUsd(Math.round(dollars * 1_000_000))}` : ""}`}
      </button>
      <button type="button" onClick={addLeg} className="mt-2 w-full rounded-xl bg-[#2a2a30] py-3 text-sm text-white">
        Add {label} to Combo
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
      <button type="button" className="mt-3 w-full py-2 text-sm text-[#c4b6ff]" onClick={() => router.push("/combo")}>
        Open Combo
      </button>
    </aside>
  );
}
