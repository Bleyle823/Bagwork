"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Crest, When } from "./bits";
import { useAuth, useCombo, type SlipLeg } from "./state";
import { formatAsk, formatMult, formatPct, formatUsd } from "@/lib/money";
import type { QuestionView } from "@/lib/types";

const filters = ["All", "15 min", "Sports", "NBA", "NFL", "Premier League", "DFB-Pokal", "La Liga", "Bundesliga", "Ligue 1", "Esports", "Crypto", "Finance"];

export function ComboScreen({
  questions,
  preset,
  signedIn,
  cashMicro,
}: {
  questions: QuestionView[];
  preset: SlipLeg[];
  signedIn: boolean;
  cashMicro: number;
}) {
  const combo = useCombo();
  const openAuth = useAuth();
  const router = useRouter();
  const seeded = useRef(false);
  const [filter, setFilter] = useState("All");
  const [quotes, setQuotes] = useState<{ maker: string; payoutMicro: number; multiplier: number }[]>([]);
  const [fee, setFee] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (seeded.current || preset.length === 0 || combo.legs.length > 0) return;
    seeded.current = true;
    for (const leg of preset) combo.add(leg);
  }, [combo, preset]);

  const stake = Number(combo.stake);
  const legKey = combo.legs.map((leg) => leg.outcomeId).join(",");

  useEffect(() => {
    if (combo.legs.length < 2 || !Number.isFinite(stake) || stake < 1) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch("/api/combos/quote", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ outcomeIds: combo.legs.map((leg) => leg.outcomeId), stakeUsd: stake }),
        signal: controller.signal,
      })
        .then(async (response) => {
          const body = await response.json();
          if (!response.ok) throw new Error(body.error);
          setQuotes(body.quotes);
          setFee(body.feeMicro);
          setMessage(null);
        })
        .catch((error: Error) => {
          if (error.name !== "AbortError") setMessage(error.message);
        });
    }, 180);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [combo.legs, legKey, stake]);

  const visible = useMemo(() => {
    return questions.filter((question) => {
      if (filter === "All") return true;
      if (filter === "15 min") return question.frequency === "15m";
      if (filter === "Sports") return question.category === "sports";
      if (filter === "Esports") return question.category === "esports";
      if (filter === "Crypto") return question.category === "crypto";
      if (filter === "Finance") return question.category === "finance";
      return question.subcategory === filter;
    });
  }, [filter, questions]);

  const groups = new Map<string, QuestionView[]>();
  for (const question of visible) {
    const key = question.frequency === "15m" ? "Next 15 min" : "Today";
    groups.set(key, [...(groups.get(key) ?? []), question]);
  }

  const shown = combo.legs.length < 2 || !Number.isFinite(stake) || stake < 1 ? [] : quotes;
  const best = shown[0];
  const feeMicro = shown.length ? fee : 0;
  const cost = (Number.isFinite(stake) ? stake : 0) + feeMicro / 1_000_000;

  async function accept() {
    if (!signedIn) {
      openAuth();
      return;
    }
    if (!best) return;
    setPending(true);
    const response = await fetch("/api/combos/accept", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        outcomeIds: combo.legs.map((leg) => leg.outcomeId),
        stakeUsd: stake,
        maker: best.maker,
      }),
    });
    const body = await response.json();
    setPending(false);
    if (!response.ok) {
      setMessage(body.error ?? "Could not place the combo.");
      return;
    }
    setMessage(`${best.maker} confirmed. Pays ${formatUsd(body.payoutMicro)} if every leg wins.`);
    combo.clear();
    router.refresh();
  }

  return (
    <div className="mx-auto grid max-w-[1240px] gap-4 px-3 py-4 lg:grid-cols-[180px_minmax(0,1fr)_320px]">
      <aside className="hidden lg:block">
        {filters.map((item) => (
          <button key={item} type="button" onClick={() => setFilter(item)} className={`mb-1 block w-full rounded-xl px-3 py-2 text-left text-sm ${filter === item ? "bg-[#2a2a30]" : "text-[#c8c8d0]"}`}>
            {item}
          </button>
        ))}
      </aside>
      <section>
        <div className="mb-3 flex gap-2 overflow-x-auto lg:hidden">
          {filters.map((item) => (
            <button key={item} type="button" onClick={() => setFilter(item)} className="shrink-0 rounded-full bg-[#222228] px-3 py-1 text-sm">
              {item}
            </button>
          ))}
        </div>
        {[...groups.entries()].map(([label, rows]) => (
          <div key={label} className="mb-6">
            <h2 className="mb-2 text-sm text-[#9a9aa6]">{label}</h2>
            <div className="divide-y divide-white/5 rounded-2xl border border-white/5 bg-[#141418]">
              {rows.map((question) => (
                <div key={question.id} className="flex flex-wrap items-center gap-3 px-3 py-3">
                  <Crest badge={question.outcomes[0]?.badge ?? "•"} color={question.outcomes[0]?.color ?? "#444"} image={question.outcomes[0]?.imageUrl || question.imageUrl} />
                  <div className="min-w-[180px] flex-1">
                    <p className="text-sm">{question.title}</p>
                    <p className="text-xs text-[#8d8d98]">
                      {question.meta?.spot ?? formatUsd(question.volumeMicro, 0)} · <When iso={question.closesAt} status={question.status} live={question.live} />
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {question.outcomes.slice(0, 2).map((outcome) => {
                      const on = combo.legs.some((leg) => leg.outcomeId === outcome.id);
                      return (
                        <button
                          key={outcome.id}
                          type="button"
                          onClick={() =>
                            combo.add({
                              questionId: question.id,
                              outcomeId: outcome.id,
                              title: question.title,
                              name: outcome.name,
                              priceTenths: outcome.priceTenths,
                              color: outcome.color,
                              badge: outcome.badge,
                            })
                          }
                          className={`rounded-full border px-3 py-1.5 text-sm ${on ? "border-[#7c6bff] bg-[#7c6bff] text-white" : "border-white/10"}`}
                        >
                          {outcome.name} {formatPct(outcome.priceTenths)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>
      <aside className="h-fit rounded-2xl border border-white/5 bg-[#16161a] p-4 lg:sticky lg:top-28">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Your Combo {combo.legs.length} of 5</h2>
          <button type="button" onClick={combo.clear} className="text-xs text-[#9a9aa6]">
            Clear
          </button>
        </div>
        <ul className="mt-3 space-y-2">
          {combo.legs.map((leg) => (
            <li key={leg.outcomeId} className="flex items-start justify-between gap-2 text-sm">
              <span>
                <span className="block text-[#d7d7de]">{leg.title}</span>
                <span className="text-[#9a9aa6]">
                  {leg.name} {formatAsk(leg.priceTenths)}
                </span>
              </span>
              <button type="button" onClick={() => combo.remove(leg.questionId)} aria-label={`Remove ${leg.title}`}>
                ✕
              </button>
            </li>
          ))}
          {combo.legs.length === 0 ? <li className="text-sm text-[#8d8d98]">Pick 2 to 5 outcomes. One from each market.</li> : null}
        </ul>
        <label className="mt-4 block text-sm text-[#9a9aa6]">
          Amount
          <input value={combo.stake} onChange={(event) => combo.setStake(event.target.value)} inputMode="decimal" className="mt-1 w-full bg-transparent text-right text-3xl text-white outline-none" />
        </label>
        <p className="text-right text-xs text-[#8d8d98]">Cash {formatUsd(cashMicro)}</p>
        <div className="mt-2 flex gap-2">
          {[5, 25, 100].map((step) => (
            <button key={step} type="button" className="flex-1 rounded-full bg-[#2a2a30] py-1 text-sm" onClick={() => combo.setStake(String((Number(combo.stake) || 0) + step))}>
              +${step}
            </button>
          ))}
        </div>
        <div className="mt-4">
          <p className="text-sm text-[#9a9aa6]">To win · {best ? best.maker : "Waiting on makers"}</p>
          <p className="text-3xl font-semibold text-[#3dd68c]">{best ? formatUsd(best.payoutMicro) : "—"}</p>
          <p className="text-sm text-[#c4b6ff]">{best ? `Pays ${formatMult(best.multiplier)}` : "Add two legs"}</p>
        </div>
        {shown.length > 1 ? (
          <ul className="mt-2 space-y-1 text-xs text-[#9a9aa6]">
            {shown.map((quote) => (
              <li key={quote.maker}>
                {quote.maker} {formatMult(quote.multiplier)}
              </li>
            ))}
          </ul>
        ) : null}
        {message ? <p className="mt-3 text-sm">{message}</p> : null}
        <button type="button" disabled={pending || combo.legs.length < 2} onClick={accept} className="mt-4 w-full rounded-full bg-[#7c6bff] py-3 font-medium disabled:opacity-50">
          {!signedIn ? "Sign in to trade" : pending ? "Confirming with maker…" : `Place combo ${formatUsd(Math.round(cost * 1_000_000))}`}
        </button>
        <p className="mt-2 text-xs text-[#8d8d98]">Fee is 1% of stake. A win pays only if every leg hits. Devnet test USDC.</p>
      </aside>
    </div>
  );
}
