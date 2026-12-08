"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BetSuccess, Crest } from "./bits";
import { useWalletSigner } from "./appkit-bus";
import { placeAndLock } from "./lock-flow";
import { useAuth, useCombo, type SlipLeg } from "./state";
import { formatMult, formatPct, formatQuote, formatUsd } from "@/lib/money";
import { useOdds } from "./odds-pref";
import { comboWindowOpen, twoSided } from "@bagwork/engine";
import { comboConflict, slipFromQuestion, venueLabel } from "@/lib/parlay";
import { localCrest } from "@/lib/logos";
import { requestQuotes } from "@/lib/quotes";
import type { QuestionView } from "@/lib/types";
import { DemoStrip } from "./demo-strip";
import { useSendTx } from "./send-chain";
import { notifySessionUpdated } from "@/lib/session-sync";

const LEAGUES = ["NBA", "NFL", "Premier League", "DFB-Pokal", "La Liga", "Bundesliga", "Ligue 1"];
const RAIL = ["All", "Kalshi", "Polymarket", "15 min", "Sports", ...LEAGUES, "Other", "Esports", "Crypto", "Finance"];
const CLOCK = Date.parse("2026-12-03T12:00:00Z");

function impliedTenths(legs: { priceTenths: number; side: "yes" | "no" }[]) {
  const probability = legs.reduce((acc, leg) => acc * (shownPrice(leg) / 1000), 1);
  return Math.min(999, Math.max(1, Math.round(probability * 1000)));
}

function complement(priceTenths: number) {
  return Math.min(999, Math.max(1, 1000 - priceTenths));
}

function shownPrice(leg: { priceTenths: number; side: "yes" | "no" }) {
  return leg.side === "no" ? complement(leg.priceTenths) : leg.priceTenths;
}

function matches(question: QuestionView, filter: string, q: string) {
  const text = `${question.title} ${question.subcategory} ${question.outcomes.map((outcome) => outcome.name).join(" ")}`.toLowerCase();
  if (q && !text.includes(q.toLowerCase())) return false;
  if (question.outcomes.filter((outcome) => /o\/u|spread /i.test(outcome.name)).length >= 2) return false;
  if (filter === "Kalshi") return question.source === "kalshi";
  if (filter === "Polymarket") return question.source === "polymarket";
  if (filter === "All") return question.kind === "match" || question.category !== "sports";
  if (filter === "15 min") return question.frequency === "15m";
  if (filter === "Sports") return question.category === "sports" && question.kind === "match";
  if (filter === "Crypto") return question.category === "crypto";
  if (filter === "Finance") return question.category === "finance";
  if (filter === "Esports") return question.category === "esports";
  if (LEAGUES.some((league) => league.toLowerCase() === filter.toLowerCase()) && question.kind !== "match") return false;
  if (filter === "Other") {
    const named = LEAGUES.some((league) => question.subcategory.toLowerCase() === league.toLowerCase());
    return (question.category === "sports" || question.category === "esports") && question.kind === "match" && !named;
  }
  return question.subcategory.toLowerCase().includes(filter.toLowerCase());
}

function matchup(question: QuestionView) {
  const rows = question.outcomes.filter((outcome) => !/^(draw|field|yes|no)$/i.test(outcome.name) && !/o\/u|spread /i.test(outcome.name));
  if (question.kind === "match") return rows.slice(0, 3);
  if ((question.category === "sports" || question.category === "esports") && rows.length >= 2 && rows.length <= 3) return rows;
  return null;
}

function dayOf(iso: string | null, now: number) {
  const zone = "America/New_York";
  const when = new Date(iso ?? now);
  const keyOf = (value: number) =>
    new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
  const sub = new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short", month: "short", day: "numeric" }).format(when);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(when);
  const today = keyOf(now);
  const tomorrow = keyOf(now + 86_400_000);
  const day = keyOf(when.getTime());
  const label = day === today ? "Today" : day === tomorrow ? "Tomorrow" : sub;
  const [month, date, year] = day.split("/");
  return { key: day, label, sub, time, sort: Date.UTC(Number(year), Number(month) - 1, Number(date)) };
}

function favorite(question: QuestionView): SlipLeg | null {
  const outcome = [...question.outcomes]
    .filter((item) => !/^(other|field|draw|yes|no|team [a-z0-9]+)$/i.test(item.name) && !/\b(other|another) team\b/i.test(item.name))
    .sort((a, b) => b.priceTenths - a.priceTenths)[0];
  if (!outcome || !twoSided(outcome.priceTenths)) return null;
  return slipFromQuestion(question, outcome, "yes");
}

function takeLegs(candidates: Array<SlipLeg | null | undefined>, max = 3) {
  const legs: SlipLeg[] = [];
  for (const leg of candidates) {
    if (!leg || comboConflict(legs, leg)) continue;
    legs.push(leg);
    if (legs.length >= max) break;
  }
  return legs;
}

function mixedPack(questions: QuestionView[]) {
  const kalshi = questions.filter((question) => question.source === "kalshi").map(favorite);
  const poly = questions.filter((question) => question.source === "polymarket").map(favorite);
  for (const left of kalshi) {
    if (!left) continue;
    for (const right of poly) {
      if (!right || comboConflict([left], right)) continue;
      return [left, right];
    }
  }
  return [];
}

function starters(questions: QuestionView[], now: number) {
  const open = questions.filter((question) => comboWindowOpen(question.closesAt, now));
  const grouped = new Map<string, SlipLeg[]>();
  for (const question of open.filter((item) => item.category === "sports" && item.kind === "match")) {
    const leg = favorite(question);
    if (!leg) continue;
    const list = grouped.get(question.subcategory) ?? [];
    list.push(leg);
    grouped.set(question.subcategory, list);
  }
  const sports = takeLegs([...grouped.values()].sort((left, right) => right.length - left.length)[0] ?? []);
  const finance = takeLegs(open.filter((question) => question.category === "finance" || question.category === "crypto").map(favorite));
  const esports = takeLegs(open.filter((question) => question.category === "esports").map(favorite));
  const mixed = mixedPack(open);
  const packs: { category: string; legs: SlipLeg[] }[] = [];
  const financeLabel = open.some((question) => question.category === "finance") ? "Finance" : "Crypto";
  if (mixed.length >= 2) packs.push({ category: "Kalshi + Polymarket", legs: mixed });
  if (sports.length >= 2) packs.push({ category: "Sports", legs: sports });
  if (finance.length >= 2) packs.push({ category: financeLabel, legs: finance });
  if (esports.length >= 2) packs.push({ category: "Esports", legs: esports });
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
      {name === "Kalshi" ? <path d="M4 3h2.2l3 4.2L12.4 3H15l-4.4 6.1V13h-2.4V9.1L4 3z" fill="currentColor" /> : null}
      {name === "Polymarket" ? <path d="M3.5 12.5 8 3.5l4.5 9H3.5zm2.3-1.6h4.4L8 6.8 5.8 10.9z" fill="currentColor" /> : null}
      {name !== "All" && name !== "15 min" && name !== "Sports" && name !== "Crypto" && name !== "Finance" && name !== "Kalshi" && name !== "Polymarket" ? (
        <circle cx="8" cy="8" r="3" fill="currentColor" />
      ) : null}
    </svg>
  );
}

const FROM_QUERY: Record<string, string> = {
  nfl: "NFL",
  nba: "NBA",
  epl: "Premier League",
  dfb_pokal: "DFB-Pokal",
  la_liga: "La Liga",
  bundesliga: "Bundesliga",
  ligue_1: "Ligue 1",
  other: "Other",
  sports: "Sports",
  crypto: "Crypto",
  finance: "Finance",
  esports: "Esports",
  kalshi: "Kalshi",
  polymarket: "Polymarket",
};

function comboHref(item: string) {
  if (item === "All") return "/combo";
  if (item === "Kalshi") return "/combo?venue=kalshi";
  if (item === "Polymarket") return "/combo?venue=polymarket";
  if (item === "15 min") return "/combo?category=crypto&pace=15m";
  if (item === "Sports") return "/combo?category=sports";
  if (item === "Crypto") return "/combo?category=crypto";
  if (item === "Finance") return "/combo?category=finance";
  if (item === "Esports") return "/combo?category=esports";
  const slug = Object.entries(FROM_QUERY).find(([, name]) => name === item)?.[0];
  return slug ? `/combo?category=sports&league=${slug}` : "/combo";
}

export function ComboScreen({
  questions,
  preset,
  query,
  signedIn,
  cashMicro,
  league,
  category,
  pace,
  venue,
}: {
  questions: QuestionView[];
  preset: SlipLeg[];
  query: string;
  signedIn: boolean;
  cashMicro: number;
  league?: string;
  category?: string;
  pace?: string;
  venue?: string;
}) {
  const combo = useCombo();
  const [odds] = useOdds();
  const openAuth = useAuth();
  const { canSign } = useWalletSigner();
  const router = useRouter();
  const sendTx = useSendTx();
  const seeded = useRef(false);
  const [quoteTick, setQuoteTick] = useState(0);
  const [filter, setFilter] = useState(
    pace === "15m" ? "15 min" : FROM_QUERY[venue ?? ""] ?? FROM_QUERY[league ?? ""] ?? FROM_QUERY[category ?? ""] ?? "All",
  );
  const [now, setNow] = useState(CLOCK);
  const [quotes, setQuotes] = useState<{ maker: string; payoutMicro: number; multiplier: number }[]>([]);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ detail: string; signature: string | null } | null>(null);
  const [fee, setFee] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const preparedLock = useRef<{ key: string; ready: string | null; pending: Promise<string | null> } | null>(null);

  useEffect(() => {
    const start = window.setTimeout(() => setNow(Date.now()), 0);
    return () => window.clearTimeout(start);
  }, []);

  useEffect(() => {
    if (seeded.current || combo.legs.length > 0) return;
    if (preset.length >= 2) {
      seeded.current = true;
      combo.replace(preset.slice(0, 5));
      return;
    }
    if (!signedIn) return;
    const pack = starters(questions, now).find((item) => item.legs.length >= 2);
    if (!pack) return;
    seeded.current = true;
    combo.replace(pack.legs);
  }, [combo, now, preset, questions, signedIn]);

  const stake = Number(combo.stake);
  const legKey = combo.legs.map((leg) => `${leg.outcomeId}:${leg.side}`).join(",");
  const canQuote = signedIn && combo.legs.length >= 2 && Number.isFinite(stake) && stake >= 1 && stake <= 1000;

  useEffect(() => {
    if (!canQuote) {
      setQuotes([]);
      setFee(0);
      setRequestId(null);
      setQuoting(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setQuoting(true);
      requestQuotes(
        combo.legs.map((leg) => ({ outcomeId: leg.outcomeId, side: leg.side })),
        stake,
        controller.signal,
      )
        .then((body) => {
          const next = body.quotes ?? [];
          setQuotes(next);
          setFee(body.feeMicro);
          setRequestId(body.requestId ?? null);
          setMessage(next.length ? null : "No maker quote yet. Retry in a moment.");
        })
        .catch((error: Error) => {
          if (error.name !== "AbortError") {
            setQuotes([]);
            setMessage(error.message);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setQuoting(false);
        });
    }, 180);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [canQuote, combo.legs, legKey, quoteTick, stake]);

  useEffect(() => {
    const best = quotes[0];
    if (!canQuote || !requestId || !best) {
      preparedLock.current = null;
      return;
    }
    const key = `${requestId}:${stake}:${legKey}`;
    const controller = new AbortController();
    const pending = fetch("/api/combos/accept", {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        legs: combo.legs.map((leg) => ({ outcomeId: leg.outcomeId, side: leg.side })),
        stakeUsd: stake,
        maker: best.maker,
        requestId,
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
  }, [canQuote, combo.legs, legKey, quotes, requestId, stake]);

  const visible = useMemo(
    () => questions.filter((question) => matches(question, filter, query.trim()) && comboWindowOpen(question.closesAt, now)),
    [filter, query, questions, now],
  );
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
  const ideas = useMemo(() => (combo.legs.length === 0 ? starters(questions, now) : []), [combo.legs.length, questions, now]);
  const crests = useMemo(() => {
    const logos = new Map<string, string>();
    for (const question of questions) {
      if (question.imageUrl && !logos.has(question.subcategory)) logos.set(question.subcategory, question.imageUrl);
    }
    return logos;
  }, [questions]);

  const shown = canQuote ? quotes : [];
  const best = shown[0];
  const feeMicro = shown.length ? fee : 0;
  const cost = Number.isFinite(stake) ? Math.min(1000, Math.max(0, stake)) : 0;

  function legFrom(question: QuestionView, outcome: QuestionView["outcomes"][number], side: "yes" | "no"): SlipLeg {
    return slipFromQuestion(question, outcome, side);
  }

  function tryAdd(leg: SlipLeg) {
    const problem = comboConflict(combo.legs, leg);
    if (problem) {
      setMessage(problem);
      return;
    }
    setMessage(null);
    combo.add(leg);
  }

  function selected(outcomeId: string, side: "yes" | "no") {
    return combo.legs.some((leg) => leg.outcomeId === outcomeId && leg.side === side);
  }

  async function accept() {
    if (!best) return;
    setPending(true);
    const payload = {
      legs: combo.legs.map((leg) => ({ outcomeId: leg.outcomeId, side: leg.side })),
      stakeUsd: stake,
      maker: best.maker,
      requestId,
    };
    const readyKey = `${requestId}:${stake}:${legKey}`;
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
          body: JSON.stringify({ ...payload, signature, requestId: payload.requestId }),
        });
        const confirmed = await confirm.json();
        if (!confirm.ok) throw new Error(confirmed.error ?? "Lock landed but Bagwork could not record the combo.");
        setReceipt({
          signature,
          detail: `Combo locked with ${payload.maker}. Pays ${formatUsd(Number(confirmed.payoutMicro ?? 0))} if every leg wins.`,
        });
        combo.clear();
        notifySessionUpdated();
        return;
      }
      const result = await placeAndLock({
        canSign,
        signedIn,
        sendTx,
        onStatus: setMessage,
        async refreshQuote() {
          const fresh = await requestQuotes(
            combo.legs.map((leg) => ({ outcomeId: leg.outcomeId, side: leg.side })),
            stake,
          );
          const next = fresh.quotes?.[0];
          if (!next) throw new Error("No quote yet. Try again in a moment.");
          payload.maker = next.maker;
          payload.requestId = fresh.requestId ?? next.requestId ?? null;
          setQuotes(fresh.quotes ?? []);
          setFee(fresh.feeMicro);
          setRequestId(payload.requestId);
        },
        async submit() {
          const response = await fetch("/api/combos/accept", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          });
          const body = await response.json();
          if (!response.ok) throw new Error(body.error ?? "Could not place the combo.");
          return body as { transaction?: string; signature?: string; payoutMicro?: number };
        },
        async confirm(signature, placed) {
          const confirm = await fetch("/api/combos/confirm", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ ...payload, signature, requestId: payload.requestId }),
          });
          const body = await confirm.json();
          if (!confirm.ok) throw new Error(body.error ?? "Lock landed but Bagwork could not record the combo.");
          return { ...placed, ...body, signature };
        },
      });
      const sig = typeof result.signature === "string" ? result.signature : null;
      setReceipt({
        signature: sig,
        detail: `Combo locked with ${payload.maker}. Pays ${formatUsd(Number(result.payoutMicro ?? 0))} if every leg wins.`,
      });
      combo.clear();
      notifySessionUpdated();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not place the combo.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1240px] px-3 py-4">
    <DemoStrip signedIn={signedIn} cashMicro={cashMicro} />
    <div className="grid gap-4 lg:grid-cols-[200px_minmax(0,1fr)_320px]">
      <nav aria-label="Categories" className="flex gap-2 overflow-x-auto lg:block">
        {RAIL.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => {
              setFilter(item);
              router.replace(comboHref(item), { scroll: false });
            }}
            className={`mb-1 flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-left text-sm ${filter === item ? "bg-[#2a2a30] text-white" : "text-[#c8c8d0]"}`}
          >
            {localCrest(item) || crests.get(item) ? (
              <Crest badge={item.slice(0, 3).toUpperCase()} color="#2a2a30" image={localCrest(item) || crests.get(item)} />
            ) : (
              <RailMark name={item} />
            )}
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
            {day.rows.map(({ question, time }) => {
              const teams = matchup(question);
              return (
              <article key={question.id} className="border-b border-white/10 py-2">
                <Link href={`/markets/${question.slug}`} className="flex items-center gap-2 py-2 text-sm text-[#9a9aa6]">
                  <Crest badge={question.subcategory.slice(0, 3).toUpperCase()} color="#2a2a30" image={localCrest(question.subcategory) || question.imageUrl} />
                  <span>{question.subcategory}</span>
                  <span>{venueLabel(question.source)}</span>
                  <span>{time}</span>
                  <span aria-hidden>›</span>
                </Link>
                {(teams ?? question.outcomes).map((outcome) => {
                  if (teams) {
                    const on = selected(outcome.id, "yes");
                    return (
                      <div key={outcome.id} className="flex items-center gap-3 py-1.5">
                        <Crest badge={outcome.badge} color={outcome.color} image={outcome.imageUrl} />
                        <Link href={`/markets/${question.slug}`} className="min-w-0 flex-1 text-sm font-medium">
                          {outcome.name}
                        </Link>
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-label={`${outcome.name} to win, ${formatPct(outcome.priceTenths)} chance`}
                          onClick={() => tryAdd(legFrom(question, outcome, "yes"))}
                          className={`h-10 w-[148px] shrink-0 rounded-[10px] border text-sm font-medium ${on ? "border-[#7c6bff] bg-[#7c6bff] text-white" : "border-white/10 bg-[#1c1c20] text-[#ececf1]"}`}
                        >
                          {outcome.badge} {formatPct(outcome.priceTenths)}
                        </button>
                      </div>
                    );
                  }
                  return (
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
                            onClick={() => tryAdd(legFrom(question, outcome, side))}
                            className={`min-w-[92px] rounded-full border px-3 py-2 text-sm ${on ? "border-[#7c6bff] bg-[#7c6bff] text-white" : "border-white/10 bg-[#17171b]"}`}
                          >
                            {side === "yes" ? "Yes" : "No"} {formatPct(price)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  );
                })}
              </article>
              );
            })}
          </div>
        ))}
      </section>
      <aside aria-label="Your Combo" className="h-fit rounded-3xl border border-white/10 bg-[#17171b] p-4 lg:sticky lg:top-28">
        {receipt ? (
          <BetSuccess
            detail={receipt.detail}
            signature={receipt.signature}
            onDone={() => {
              setReceipt(null);
              router.refresh();
            }}
          />
        ) : (
        <>
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Your Combo</h2>
          {combo.legs.length > 0 ? <span className="text-sm text-[#9a9aa6]">{combo.legs.length} of 5</span> : null}
        </div>
        {combo.legs.length === 0 ? (
          <div>
            <p className="mt-3 text-sm text-[#9a9aa6]">Kalshi and Polymarket in one Combo. Odds from those books; USDC locks on Solana.</p>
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
                        <Crest badge={leg.badge} color={leg.color} image={leg.imageUrl} />
                        <span>
                          {leg.name} to win{leg.venue ? ` · ${venueLabel(leg.venue)}` : ""}
                        </span>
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
            <ol className="relative mt-4 ml-1 border-l border-white/15">
              {combo.legs.map((leg) => (
                <li key={`${leg.outcomeId}:${leg.side}`} className="relative pb-4 pl-4">
                  <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#d7d7de]" />
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 truncate text-[11px] text-[#8d8d98]">{leg.title}</p>
                    <button type="button" onClick={() => combo.remove(leg.questionId)} aria-label={`Remove ${leg.name}`} className="text-[#9a9aa6]">
                      ×
                    </button>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-sm">
                    <Crest badge={leg.badge} color={leg.color} image={leg.imageUrl} />
                    <span className="min-w-0 flex-1 truncate">{leg.side === "no" ? `No ${leg.name}` : leg.name}</span>
                    <span className="tabular-nums">{formatQuote(shownPrice(leg), odds)}</span>
                  </div>
                </li>
              ))}
            </ol>
            <dl className="mt-2 space-y-2 border-t border-white/10 pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-[#9a9aa6]">Odds</dt>
                <dd>{combo.legs.length >= 2 ? formatQuote(impliedTenths(combo.legs), odds) : "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#9a9aa6]">Cost</dt>
                <dd>{formatUsd(Math.round(cost * 1_000_000))}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#9a9aa6]">To win</dt>
                <dd className="font-medium text-[#3dd68c]">{best ? formatUsd(best.payoutMicro) : "—"}</dd>
              </div>
            </dl>
            <label className="mt-4 block text-sm text-[#9a9aa6]">
              Amount
              <input value={combo.stake} onChange={(event) => combo.setStake(event.target.value)} inputMode="decimal" className="mt-1 w-full bg-transparent text-right text-3xl text-white outline-none" />
            </label>
            <p className="text-right text-xs text-[#8d8d98]">Cash {formatUsd(cashMicro)}</p>
            {feeMicro > 0 ? <p className="text-right text-xs text-[#8d8d98]">Taker fee {formatUsd(feeMicro)}</p> : null}
            <div className="mt-2 flex gap-2">
              {[5, 25, 100].map((step) => (
                <button key={step} type="button" className="flex-1 rounded-full bg-[#2a2a30] py-1 text-sm" onClick={() => combo.setStake(String((Number(combo.stake) || 0) + step))}>
                  +${step}
                </button>
              ))}
              <button type="button" className="flex-1 rounded-full bg-[#2a2a30] py-1 text-sm" onClick={() => combo.setStake(String(Math.max(1, Math.min(1000, Math.floor(cashMicro / 1_000_000)))))}>
                Max
              </button>
            </div>
            {combo.legs.length >= 2 ? (
              <p className="mt-3 text-sm text-[#9a9aa6]">{best ? `${best.maker} · ${formatMult(best.multiplier)}` : quoting ? "Getting a quote…" : "Waiting on makers"}</p>
            ) : (
              <p className="mt-4 text-sm text-[#9a9aa6]">Add 2 to 5 markets</p>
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
            {!signedIn ? (
              <button type="button" onClick={openAuth} className="mt-3 w-full rounded-full bg-[#7c6bff] py-3 text-sm font-medium text-white">
                Sign in to get a quote
              </button>
            ) : combo.legs.length >= 2 && shown.length === 0 && !message ? (
              <p className="mt-3 text-sm text-[#c4b6ff]">{quoting ? "Getting a quote…" : "No quote yet."}</p>
            ) : null}
            {signedIn && combo.legs.length >= 2 && !quoting && shown.length === 0 ? (
              <button type="button" onClick={() => setQuoteTick((tick) => tick + 1)} className="mt-2 text-sm text-[#c4b6ff]">
                Retry quote
              </button>
            ) : null}
            {message ? <p className="mt-3 text-sm">{message}</p> : null}
            {signedIn ? (
              <button
                type="button"
                disabled={pending || quoting || combo.legs.length < 2 || stake < 1 || stake > 1000}
                onClick={() => {
                  if (!best) {
                    setQuoteTick((tick) => tick + 1);
                    return;
                  }
                  void accept();
                }}
                className="mt-4 w-full rounded-full bg-[#7c6bff] py-3 font-medium disabled:opacity-50"
              >
                {!best
                  ? quoting
                    ? "Getting a quote…"
                    : "Retry quote"
                  : pending
                    ? canSign
                      ? "Approve lock…"
                      : "Connect in Reown…"
                    : `Place combo ${formatUsd(Math.round(cost * 1_000_000))}`}
              </button>
            ) : null}
            <p className="mt-2 text-xs text-[#8d8d98]">1% taker fee on the bet, odds on the rest. 1% of profit at settlement. Nothing is sent to Kalshi or Polymarket.</p>
          </div>
        )}
        </>
        )}
      </aside>
    </div>
    </div>
  );
}
