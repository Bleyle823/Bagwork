"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Crest } from "./bits";
import { useAuth, useCombo, type SlipLeg } from "./state";
import { formatMult, formatPct, formatUsd } from "@/lib/money";
import { postJson } from "@/lib/post";
import type { QuestionView } from "@/lib/types";

const LEAGUES = ["NBA", "NFL", "Premier League", "DFB-Pokal", "La Liga", "Bundesliga", "Ligue 1"];
const RAIL = ["All", "15 min", "Sports", ...LEAGUES, "Other", "Crypto", "Finance"];
const CLOCK = Date.parse("2026-12-01T12:00:00Z");

function complement(priceTenths: number) {
  return Math.min(999, Math.max(1, 1000 - priceTenths));
}

function shownPrice(leg: SlipLeg) {
  return leg.side === "no" ? complement(leg.priceTenths) : leg.priceTenths;
}

function matches(question: QuestionView, filter: string, q: string) {
  const text = `${question.title} ${question.subcategory} ${question.outcomes.map((outcome) => outcome.name).join(" ")}`.toLowerCase();
  if (q && !text.includes(q.toLowerCase())) return false;
  if (filter === "All") return true;
  if (filter === "15 min") return question.frequency === "15m";
  if (filter === "Sports") return question.category === "sports";
  if (filter === "Crypto") return question.category === "crypto";
  if (filter === "Finance") return question.category === "finance";
  if (filter === "Other") {
    const named = LEAGUES.some((league) => question.subcategory.toLowerCase() === league.toLowerCase());
    return (question.category === "sports" || question.category === "esports") && !named;
  }
  return question.subcategory.toLowerCase() === filter.toLowerCase();
}

function dayOf(iso: string | null, now: number) {
  const when = new Date(iso ?? now);
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const day = new Date(when);
  day.setHours(0, 0, 0, 0);
  const diff = Math.round((day.getTime() - start.getTime()) / 86_400_000);
  const sub = when.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const label = diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : sub;
  const time = when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return { key: String(day.getTime()), label, sub, time, sort: day.getTime() };
}

function favorite(question: QuestionView): SlipLeg | null {
  const outcome = [...question.outcomes].sort((a, b) => b.priceTenths - a.priceTenths)[0];
  if (!outcome || outcome.priceTenths < 80 || outcome.priceTenths > 920) return null;
  return {
    questionId: question.id,
    outcomeId: outcome.id,
    title: question.title,
    name: outcome.name,
    priceTenths: outcome.priceTenths,
    color: outcome.color,
    badge: outcome.badge,
    side: "yes",
  };
}

function starters(questions: QuestionView[]) {
  const sports = questions.filter((question) => question.category === "sports").map(favorite).filter((leg): leg is SlipLeg => Boolean(leg));
  const finance = questions.filter((question) => question.category === "finance" || question.category === "crypto").map(favorite).filter((leg): leg is SlipLeg => Boolean(leg));
  const packs: { category: string; legs: SlipLeg[] }[] = [];
  const financeLabel = questions.some((question) => question.category === "finance") ? "Finance" : "Crypto";
  if (sports.length >= 2) packs.push({ category: "Sports", legs: sports.slice(0, 3) });
  if (finance.length >= 2) packs.push({ category: financeLabel, legs: finance.slice(0, 3) });
  if (sports[0] && finance[0]) packs.push({ category: "Sports", legs: [sports[0], finance[0]] });
  return packs.slice(0, 3).map((pack) => {
    const probability = pack.legs.reduce((acc, leg) => acc * (leg.priceTenths / 1000), 1);
    return { ...pack, multiplier: Math.min(50, (1 / probability) * 0.968) };
  });
}

function RailMark({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0" aria-hidden>
      {name === "All" ? <path d="M2 3h5v5H2zM9 3h5v5H9zM2 9h5v4H2zM9 9h5v4H9z" fill="currentColor" /> : null}
      {name === "15 min" ? <path d="M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm.8 3v3.2l2.2 1.3-.7 1.1L7.2 9V5z" fill="currentColor" /> : null}
      {name === "Sports" ? <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" /> : null}
      {name === "Crypto" || name === "Finance" ? <path d="M4 11 8 3l4 8H4z" fill="none" stroke="currentColor" strokeWidth="1.4" /> : null}
      {name !== "All" && name !== "15 min" && name !== "Sports" && name !== "Crypto" && name !== "Finance" ? (
        <circle cx="8" cy="8" r="3" fill="currentColor" />
      ) : null}
    </svg>
  );
}

export function ComboScreen({
  questions,
  preset,
  query,
  signedIn,
  cashMicro,
}: {
  questions: QuestionView[];
  preset: SlipLeg[];
  query: string;
  signedIn: boolean;
  cashMicro: number;
}) {
  const combo = useCombo();
  const openAuth = useAuth();
  const router = useRouter();
  const seeded = useRef(false);
  const [filter, setFilter] = useState("All");
  const [now, setNow] = useState(CLOCK);
  const [quotes, setQuotes] = useState<{ maker: string; payoutMicro: number; multiplier: number }[]>([]);
  const [fee, setFee] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const start = window.setTimeout(() => setNow(Date.now()), 0);
    return () => window.clearTimeout(start);
  }, []);

  useEffect(() => {
    if (seeded.current || preset.length === 0 || combo.legs.length > 0) return;
    seeded.current = true;
    combo.replace(preset);
  }, [combo, preset]);

  const stake = Number(combo.stake);
  const legKey = combo.legs.map((leg) => `${leg.outcomeId}:${leg.side}`).join(",");

  useEffect(() => {
    if (combo.legs.length < 2 || !Number.isFinite(stake) || stake < 1) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      postJson(
        "/api/combos/quote",
        { legs: combo.legs.map((leg) => ({ outcomeId: leg.outcomeId, side: leg.side })), stakeUsd: stake },
        controller.signal,
      )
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

  const visible = useMemo(() => questions.filter((question) => matches(question, filter, query.trim())), [filter, query, questions]);
  const days = useMemo(() => {
    const groups = new Map<string, { label: string; sub: string; sort: number; rows: { question: QuestionView; time: string }[] }>();
    for (const question of visible) {
      const day = dayOf(question.closesAt, now);
      const group = groups.get(day.key) ?? { label: day.label, sub: day.sub, sort: day.sort, rows: [] };
      group.rows.push({ question, time: day.time });
      groups.set(day.key, group);
    }
    return [...groups.values()].sort((a, b) => a.sort - b.sort);
  }, [now, visible]);
  const ideas = useMemo(() => (combo.legs.length === 0 ? starters(questions) : []), [combo.legs.length, questions]);

  const shown = combo.legs.length < 2 || !Number.isFinite(stake) || stake < 1 ? [] : quotes;
  const best = shown[0];
  const feeMicro = shown.length ? fee : 0;
  const cost = (Number.isFinite(stake) ? stake : 0) + feeMicro / 1_000_000;

  function legFrom(question: QuestionView, outcome: QuestionView["outcomes"][number], side: "yes" | "no"): SlipLeg {
    return {
      questionId: question.id,
      outcomeId: outcome.id,
      title: question.title,
      name: outcome.name,
      priceTenths: outcome.priceTenths,
      color: outcome.color,
      badge: outcome.badge,
      side,
    };
  }

  function selected(outcomeId: string, side: "yes" | "no") {
    return combo.legs.some((leg) => leg.outcomeId === outcomeId && leg.side === side);
  }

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
        legs: combo.legs.map((leg) => ({ outcomeId: leg.outcomeId, side: leg.side })),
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
    <div className="mx-auto grid max-w-[1240px] gap-4 px-3 py-4 lg:grid-cols-[200px_minmax(0,1fr)_320px]">
      <nav aria-label="Categories" className="flex gap-2 overflow-x-auto lg:block">
        {RAIL.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setFilter(item)}
            className={`mb-1 flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-left text-sm ${filter === item ? "bg-[#2a2a30] text-white" : "text-[#c8c8d0]"}`}
          >
            <RailMark name={item} />
            {item}
          </button>
        ))}
      </nav>
      <section aria-label="Markets">
        {days.length === 0 ? <p className="py-8 text-sm text-[#8d8d98]">No markets in this list.</p> : null}
        {days.map((day) => (
          <div key={day.sort} className="mb-8">
            <div className="mb-2 flex items-baseline gap-3">
              <h2 className="text-2xl font-semibold">{day.label}</h2>
              {day.label === "Today" || day.label === "Tomorrow" ? <span className="text-sm text-[#9a9aa6]">{day.sub}</span> : null}
            </div>
            {day.rows.map(({ question, time }) => (
              <article key={question.id} className="border-b border-white/10 py-2">
                <Link href={`/markets/${question.slug}`} className="flex items-center gap-3 py-2 text-sm">
                  <span className="font-medium">{question.title}</span>
                  <span className="ml-auto text-[#9a9aa6]">{question.subcategory}</span>
                  <span className="text-[#9a9aa6]">{time}</span>
                  <span aria-hidden className="text-[#9a9aa6]">›</span>
                </Link>
                {question.outcomes.map((outcome) => (
                  <div key={outcome.id} className="flex items-center gap-3 py-1.5">
                    <Crest badge={outcome.badge} color={outcome.color} image={outcome.imageUrl} />
                    <Link href={`/markets/${question.slug}`} className="min-w-0 flex-1 text-sm">
                      {outcome.name}
                    </Link>
                    <div className="flex gap-2">
                      {(["yes", "no"] as const).map((side) => {
                        const price = side === "no" ? complement(outcome.priceTenths) : outcome.priceTenths;
                        const on = selected(outcome.id, side);
                        return (
                          <button
                            key={side}
                            type="button"
                            aria-pressed={on}
                            aria-label={side === "yes" ? `${outcome.name} to win, ${formatPct(price)} chance` : `No ${outcome.name}, ${formatPct(price)} chance`}
                            onClick={() => combo.add(legFrom(question, outcome, side))}
                            className={`min-w-[92px] rounded-full border px-3 py-2 text-sm ${on ? "border-[#7c6bff] bg-[#7c6bff] text-white" : "border-white/10 bg-[#17171b]"}`}
                          >
                            {side === "yes" ? "Yes" : "No"} {formatPct(price)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </article>
            ))}
          </div>
        ))}
      </section>
      <aside aria-label="Your Combo" className="h-fit rounded-3xl border border-white/10 bg-[#17171b] p-4 lg:sticky lg:top-28">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Your Combo</h2>
          {combo.legs.length > 0 ? <span className="text-sm text-[#9a9aa6]">{combo.legs.length} of 5</span> : null}
        </div>
        {combo.legs.length === 0 ? (
          <div>
            <p className="mt-3 text-sm text-[#9a9aa6]">Pick 2 to 5 from the list, or start from one of these.</p>
            <ul className="mt-4 space-y-5">
              {ideas.map((idea) => (
                <li key={idea.legs.map((leg) => leg.outcomeId).join("-")}>
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-semibold text-[#c4b5fd]">{formatMult(idea.multiplier)}</span>
                    <span className="text-xs text-[#9a9aa6]">{idea.category}</span>
                    <button
                      type="button"
                      aria-label="Use this combo"
                      onClick={() => combo.replace(idea.legs)}
                      className="ml-auto grid h-7 w-7 place-items-center rounded-full bg-[#5b4dff] text-lg leading-none text-white"
                    >
                      +
                    </button>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {idea.legs.map((leg) => (
                      <li key={leg.outcomeId} className="flex items-center gap-2 text-sm">
                        <Crest badge={leg.badge} color={leg.color} />
                        <span>{leg.name} to win</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
              {ideas.length === 0 ? <li className="text-sm text-[#8d8d98]">Add two outcomes from different markets.</li> : null}
            </ul>
          </div>
        ) : (
          <div>
            <ul className="mt-4 space-y-3">
              {combo.legs.map((leg) => (
                <li key={`${leg.outcomeId}:${leg.side}`} className="text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <span>{leg.side === "no" ? `No ${leg.name}` : `${leg.name} to win`}</span>
                    <button type="button" onClick={() => combo.remove(leg.questionId)} aria-label={`Remove ${leg.name}`} className="text-[#9a9aa6]">
                      ×
                    </button>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-[#c4b5fd]">{formatPct(shownPrice(leg))}</span>
                    {(["yes", "no"] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        onClick={() => {
                          if (leg.side !== side) combo.add({ ...leg, side });
                        }}
                        className={`rounded-full border px-2 py-0.5 text-xs ${leg.side === side ? "border-[#7c6bff] bg-[#7c6bff] text-white" : "border-white/10"}`}
                      >
                        {side === "yes" ? "Yes" : "No"}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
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
              <button type="button" className="flex-1 rounded-full bg-[#2a2a30] py-1 text-sm" onClick={() => combo.setStake(String(Math.max(1, Math.floor(cashMicro / 1_000_000))))}>
                Max
              </button>
            </div>
            {combo.legs.length >= 2 ? (
              <div className="mt-4">
                <p className="text-sm text-[#9a9aa6]">To win · {best ? best.maker : "Waiting on makers"}</p>
                <p className="text-3xl font-semibold text-[#3dd68c]">{best ? formatUsd(best.payoutMicro) : "—"}</p>
                <p className="text-sm text-[#c4b6ff]">{best ? `Pays ${formatMult(best.multiplier)}` : "Add two legs"}</p>
              </div>
            ) : (
              <p className="mt-4 text-sm text-[#9a9aa6]">Add 1 more</p>
            )}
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
              {combo.legs.length < 2 ? "Add 1 more" : !signedIn ? "Sign in to trade" : pending ? "Confirming with maker…" : `Place combo ${formatUsd(Math.round(cost * 1_000_000))}`}
            </button>
            <p className="mt-2 text-xs text-[#8d8d98]">Fee is 1% of stake. A win pays only if every leg hits. Paper USDC.</p>
          </div>
        )}
      </aside>
    </div>
  );
}
