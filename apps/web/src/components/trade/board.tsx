"use client";

import Link from "next/link";
import { useState } from "react";
import { ChanceChart } from "./chart";
import { Crest, Countdown, When } from "./bits";
import { formatAsk, formatPct, formatUsd, formatVol } from "@/lib/money";
import { PRIZE_ENDS_AT, PRIZE_POOL_MICRO } from "@/lib/catalog";
import type { CandlePoint, QuestionView } from "@/lib/types";
import { useAuth } from "./state";

function cardOutcomes(question: QuestionView) {
  const pinned = question.outcomes.filter((outcome) => outcome.pin);
  const rows = (pinned.length ? pinned : question.outcomes.filter((outcome) => outcome.name !== "Draw" && outcome.name !== "Field")).slice(0, 2);
  return rows.length ? rows : question.outcomes.slice(0, 2);
}

function binary(question: QuestionView) {
  return question.kind === "binary" || question.kind === "threshold";
}

export function MarketCard({ question }: { question: QuestionView }) {
  if (binary(question)) return <CryptoCard question={question} />;
  const rows = cardOutcomes(question);
  const match = question.kind === "match";
  return (
    <article className="rounded-2xl bg-[#272727] p-3.5">
      <Link href={`/markets/${question.slug}`} className="mb-3 flex gap-2">
        <Crest badge={question.subcategory.slice(0, 3).toUpperCase()} color="#2a2a30" image={question.imageUrl} />
        <h3 className="text-sm font-medium leading-5">{question.title}</h3>
      </Link>
      <div className="space-y-1.5">
        {rows.map((outcome) =>
          match ? (
            <Link
              key={outcome.id}
              href={`/markets/${question.slug}?outcome=${outcome.id}`}
              className="relative flex h-9 items-center overflow-hidden rounded-lg bg-[#222226] px-2 text-sm"
            >
              <span className="absolute inset-y-0 left-0" style={{ width: `${Math.min(100, outcome.priceTenths / 10)}%`, background: outcome.color, opacity: 0.9 }} />
              <span className="relative flex w-full items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <Crest badge={outcome.badge} color={outcome.color} image={outcome.imageUrl} />
                  <span className="truncate">{outcome.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2 font-medium">
                  {formatPct(outcome.priceTenths)}
                  <span className="text-xs font-normal text-white/80">{formatAsk(outcome.priceTenths)}</span>
                </span>
              </span>
            </Link>
          ) : (
            <Link key={outcome.id} href={`/markets/${question.slug}?outcome=${outcome.id}`} className="flex items-center justify-between gap-2 rounded-lg px-1 py-1 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <Crest badge={outcome.badge} color={outcome.color} image={outcome.imageUrl} />
                <span className="truncate">{outcome.name}</span>
              </span>
              <span className="font-medium">{formatPct(outcome.priceTenths)}</span>
            </Link>
          ),
        )}
      </div>
      <div className="mt-3 flex items-center justify-between text-xs text-[#8d8d98]">
        <span>{formatVol(question.volumeMicro)} Vol.</span>
        <When iso={question.closesAt} status={question.status} live={question.live} />
      </div>
    </article>
  );
}

export function CryptoCard({ question }: { question: QuestionView }) {
  const yes = question.outcomes.find((outcome) => /yes|up|above/i.test(outcome.name)) ?? question.outcomes[0];
  const no = question.outcomes.find((outcome) => outcome.id !== yes.id) ?? question.outcomes[1];
  const fast = question.frequency === "15m";
  return (
    <article className="rounded-2xl bg-[#272727] p-3.5">
      <div className="flex items-start justify-between gap-3">
        <Link href={`/markets/${question.slug}`} className="flex min-w-0 gap-2">
          <Crest badge={yes.badge} color={yes.color} image={yes.imageUrl || question.imageUrl} />
          <span>
            <h3 className="text-sm font-medium leading-5">{fast ? question.title.replace(/\?$/, "") : question.title}</h3>
            {fast && question.meta?.spot ? <p className="text-xs text-[#9a9aa6]">Spot {question.meta.spot}</p> : null}
            {!fast ? <p className="text-xs text-[#3dd68c]">{formatPct(yes.priceTenths)} chance</p> : null}
          </span>
        </Link>
        {question.meta?.spot ? <span className="shrink-0 text-xs text-[#9a9aa6]">{question.meta.spot}</span> : null}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <Link href={`/markets/${question.slug}?outcome=${yes.id}`} className="rounded-lg bg-[#222226] px-3 py-2 text-center">
          {yes.name} {formatAsk(yes.priceTenths)}
        </Link>
        {no ? (
          <Link href={`/markets/${question.slug}?outcome=${no.id}`} className="rounded-lg bg-[#3a2428] px-3 py-2 text-center text-[#ffb4bc]">
            {no.name} {formatAsk(no.priceTenths)}
          </Link>
        ) : null}
      </div>
      <div className="mt-3 flex justify-between text-xs text-[#8d8d98]">
        <span>{formatVol(question.volumeMicro)} Vol.</span>
        <When iso={question.closesAt} status={question.status} live={question.live} />
      </div>
    </article>
  );
}

export function LadderCard({ title, spot, rows }: { title: string; spot?: string; rows: QuestionView[] }) {
  const crest = rows[0]?.outcomes[0];
  return (
    <article className="rounded-2xl bg-[#272727] p-3.5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          {crest ? <Crest badge={crest.badge} color={crest.color} image={crest.imageUrl || rows[0]?.imageUrl} /> : null}
          {title} ___?
        </h3>
        {spot ? <span className="text-xs text-[#9a9aa6]">{spot}</span> : null}
      </div>
      <div className="space-y-2">
        {rows.slice(0, 4).map((row) => {
          const yes = row.outcomes.find((outcome) => /yes|up|above/i.test(outcome.name)) ?? row.outcomes[0];
          return (
            <Link key={row.id} href={`/markets/${row.slug}?outcome=${yes.id}`} className="flex items-center justify-between rounded-lg bg-[#222226] px-3 py-2 text-sm">
              <span>
                {row.meta?.direction === "down" ? "↓" : "↑"} {row.title}
              </span>
              <span>{formatPct(yes.priceTenths)}</span>
            </Link>
          );
        })}
      </div>
      <div className="mt-3 flex justify-between text-xs text-[#8d8d98]">
        <span>{formatVol(rows.reduce((sum, row) => sum + row.volumeMicro, 0))} Vol.</span>
        <When iso={rows[0]?.closesAt ?? null} status={rows[0]?.status ?? "open"} live={rows[0]?.live} />
      </div>
    </article>
  );
}

export function Filters({ base, query }: { base: string; query: Record<string, string | undefined> }) {
  const href = (patch: Record<string, string | undefined>) => {
    const next = { ...query, ...patch };
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value);
    }
    const text = params.toString();
    return text ? `${base}?${text}` : base;
  };
  const pill = "inline-flex items-center gap-1 rounded-full bg-[#222228] px-3 py-1.5";
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Link href={href({ rewards: query.rewards === "1" ? undefined : "1" })} className={query.rewards === "1" ? "rounded-full bg-white px-3 py-1.5 text-black" : pill}>
        Markets with rewards
      </Link>
      <Link href={href({ frequency: query.frequency === "15m" ? undefined : "15m" })} className={pill}>
        {query.frequency === "15m" ? "15 min" : "Any frequency"} <Caret />
      </Link>
      <Link href={href({ closing: query.closing === "today" ? "week" : query.closing === "week" ? undefined : "today" })} className={pill}>
        {query.closing === "today" ? "Today" : query.closing === "week" ? "This week" : "Any closing time"} <Caret />
      </Link>
      <Link href={href({ sort: query.sort === "closing" ? "volume" : "closing" })} className={pill}>
        {query.sort === "closing" ? "Closing soon" : "Default order"} <Caret />
      </Link>
    </div>
  );
}

function Caret() {
  return <span aria-hidden className="text-[10px] text-[#8d8d98]">▾</span>;
}

export function HomeBoard({
  questions,
  candles,
  leaders,
  hot,
  base,
  query,
  heading = "All Markets",
  empty,
}: {
  questions: QuestionView[];
  candles: CandlePoint[];
  leaders: { name: string; pnlMicro: number }[];
  hot: { multiplier: number; legs: { title: string; name: string }[] } | null;
  base: string;
  query: Record<string, string | undefined>;
  heading?: string;
  empty?: string;
}) {
  const openAuth = useAuth();
  const featured = questions.find((question) => question.featured);
  const slides = featured
    ? [featured, ...questions.filter((question) => question.id !== featured.id && question.category === featured.category && (question.kind === "match" || question.kind === "futures"))].slice(0, 5)
    : [];
  const [index, setIndex] = useState(0);
  const slide = slides[Math.min(index, Math.max(0, slides.length - 1))];
  const series = slide
    ? slide.outcomes
        .filter((outcome) => outcome.name !== "Field")
        .slice(0, 4)
        .map((outcome) => {
          const history =
            slide.id === featured?.id
              ? candles.filter((point) => point.outcomeId === outcome.id).map((point) => ({ ts: point.ts, priceTenths: point.priceTenths }))
              : [];
          return { name: outcome.name, color: outcome.color, live: outcome.priceTenths, points: history.length ? history : [outcome.priceTenths] };
        })
    : [];
  const grid = questions.filter((question) => question.kind !== "threshold" || question.frequency === "15m");
  const movers = [...questions].filter((question) => question.id !== slide?.id).sort((a, b) => b.volumeMicro - a.volumeMicro).slice(0, 3);

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-5">
      {slide ? (
        <section aria-label="Featured" className="grid items-start gap-4 lg:grid-cols-[280px_minmax(0,1fr)_300px]">
          <div>
            <div className="mb-3 flex items-center gap-3">
              <Crest badge={slide.subcategory.slice(0, 3).toUpperCase()} color="#2a2a30" image={slide.imageUrl} />
              <h1 className="text-[22px] font-semibold leading-tight tracking-tight">{slide.title}</h1>
            </div>
            <div className="space-y-2">
              {slide.outcomes
                .filter((outcome) => outcome.name !== "Field")
                .slice(0, 4)
                .map((outcome) => (
                  <Link key={outcome.id} href={`/markets/${slide.slug}?outcome=${outcome.id}`} className="flex items-center gap-2 rounded-xl bg-[#1c1c20] px-2.5 py-2 text-sm">
                    <span className="h-8 w-1 rounded-full" style={{ background: outcome.color }} />
                    <Crest badge={outcome.badge} color={outcome.color} image={outcome.imageUrl} />
                    <span className="min-w-0 flex-1 truncate">{outcome.name}</span>
                    <span className="text-base font-semibold">{formatPct(outcome.priceTenths)}</span>
                  </Link>
                ))}
            </div>
            <p className="mt-3 text-xs text-[#8d8d98]">
              {formatVol(slide.volumeMicro)} Vol. · <When iso={slide.closesAt} status={slide.status} live={slide.live} />
            </p>
          </div>
          <div>
            <div className="min-h-[240px]">
              <ChanceChart series={series} height={250} />
            </div>
            {slides.length > 1 ? (
              <div className="mt-2 flex items-center justify-center gap-3">
                <button type="button" aria-label="Previous market" onClick={() => setIndex((value) => (value - 1 + slides.length) % slides.length)} className="text-[#9a9aa6]">
                  ‹
                </button>
                <div role="group" aria-label="Choose a featured market" className="flex gap-1.5">
                  {slides.map((item, dot) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={item.title}
                      disabled={dot === index}
                      onClick={() => setIndex(dot)}
                      className={`h-1.5 rounded-full ${dot === index ? "w-4 bg-white" : "w-1.5 bg-white/30"}`}
                    />
                  ))}
                </div>
                <button type="button" aria-label="Next market" onClick={() => setIndex((value) => (value + 1) % slides.length)} className="text-[#9a9aa6]">
                  ›
                </button>
              </div>
            ) : null}
          </div>
          <aside className="space-y-3">
            <Link href={hot ? "/combo?preset=hot" : "/combo"} className="block rounded-2xl bg-[#272727] p-4">
              <div className="flex items-start justify-between">
                <p className="text-2xl font-semibold text-[#c4b6ff]">{hot ? `${hot.multiplier.toFixed(2)}x` : "Combo"}</p>
                <span className="grid h-7 w-7 place-items-center rounded-full bg-[#2a2448] text-[#c4b6ff]">+</span>
              </div>
              <p className="text-xs text-[#9a9aa6]">Sports</p>
              <ul className="mt-3 space-y-1.5 text-sm">
                {(hot?.legs ?? []).map((leg) => (
                  <li key={`${leg.title}-${leg.name}`}>{leg.name === "Yes" ? leg.title : leg.name}</li>
                ))}
                {!hot ? <li className="text-[#8d8d98]">Build a multi-leg combo.</li> : null}
              </ul>
            </Link>
            <div className="rounded-2xl bg-[#272727] p-4">
              <p className="mb-2 text-xs text-[#9a9aa6]">Today</p>
              <ul className="space-y-2">
                {movers.map((question, moverIndex) => {
                  const top = question.outcomes.find((outcome) => outcome.name !== "Draw" && outcome.name !== "Field") ?? question.outcomes[0];
                  return (
                    <li key={question.id}>
                      <Link href={`/markets/${question.slug}`} className="flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0">
                          <span className="block text-[11px] text-[#8d8d98]">{moverIndex === 0 ? "Most traded" : "Active"}</span>
                          <span className="block truncate">{top?.name === "Yes" ? question.title : `${top?.name ?? question.title}`}</span>
                        </span>
                        <span className="shrink-0 text-[#d7d7de]">{moverIndex === 0 ? formatVol(question.volumeMicro) : formatPct(top?.priceTenths ?? 0)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
            <button type="button" onClick={openAuth} className="flex w-full items-center justify-between rounded-2xl bg-[#272727] px-4 py-3 text-sm">
              <span>Sign up</span>
              <span aria-hidden>›</span>
            </button>
          </aside>
        </section>
      ) : (
        <h1 className="text-3xl font-semibold">{heading}</h1>
      )}

      <div className={`flex flex-wrap items-end justify-between gap-3 ${slide ? "mt-8" : "mt-2"}`}>
        <h2 className="text-2xl font-semibold">{slide ? "All Markets" : ""}</h2>
        <Filters base={base} query={query} />
      </div>
      {grid.length === 0 ? (
        <p className="mt-10 text-center text-[#b7b7c2]">{empty ?? "No markets match those filters."}</p>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {grid.map((question, cardIndex) => (
            <CardSlot key={question.id} question={question} cardIndex={cardIndex} leaders={leaders} showBoard={Boolean(slide)} />
          ))}
        </div>
      )}
      {empty && grid.length > 0 ? <p className="mt-10 text-center text-lg">{empty}</p> : null}
    </div>
  );
}

function CardSlot({
  question,
  cardIndex,
  leaders,
  showBoard,
}: {
  question: QuestionView;
  cardIndex: number;
  leaders: { name: string; pnlMicro: number }[];
  showBoard: boolean;
}) {
  return (
    <>
      {showBoard && cardIndex === 3 ? <LeaderCard leaders={leaders} /> : null}
      <MarketCard question={question} />
    </>
  );
}

function LeaderCard({ leaders }: { leaders: { name: string; pnlMicro: number }[] }) {
  const podium = leaders.slice(0, 3);
  return (
    <Link href="/social" className="flex flex-col justify-between rounded-2xl bg-[radial-gradient(circle_at_80%_80%,#3a2418_0%,#272727_55%)] p-4">
      <div>
        <p className="text-sm text-[#d7d7de]">Weekly Leaderboard</p>
        <p className="mt-2 text-3xl font-semibold">{formatUsd(PRIZE_POOL_MICRO, 0)}</p>
        <p className="text-sm text-[#c8c8d0]">
          <Countdown iso={PRIZE_ENDS_AT} />
        </p>
      </div>
      <ol className="mt-6 flex items-end justify-center gap-3 text-center text-xs">
        {podium.map((leader, place) => (
          <li key={leader.name} className={place === 0 ? "order-2" : place === 1 ? "order-1" : "order-3"}>
            <span className="mx-auto grid h-9 w-9 place-items-center rounded-full bg-[#2a2a30] text-[11px]">{leader.name.slice(0, 2).toUpperCase()}</span>
            <span className="mt-1 block text-[#9a9aa6]">{place + 1}</span>
          </li>
        ))}
      </ol>
    </Link>
  );
}

export function groupLadders(questions: QuestionView[]) {
  const groups = new Map<string, QuestionView[]>();
  const rest: QuestionView[] = [];
  for (const question of questions) {
    const id = question.meta?.groupId;
    if (!id) {
      rest.push(question);
      continue;
    }
    groups.set(id, [...(groups.get(id) ?? []), question]);
  }
  return { groups: [...groups.entries()], rest };
}
