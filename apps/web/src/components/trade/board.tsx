"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LiveChanceChart } from "./market-live";
import { Crest, Countdown, When } from "./bits";
import { formatAsk, formatPct, formatUsd, formatVol } from "@/lib/money";
import { PRIZE_ENDS_AT, PRIZE_POOL_MICRO } from "@/lib/catalog";
import type { CandlePoint, QuestionView } from "@/lib/types";
import { useAuth } from "./state";
import { colorSeries } from "@bagwork/venues/chart-colors";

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
    <article className="rounded-2xl bg-card p-3.5">
      <Link href={`/markets/${question.slug}`} className="mb-3 flex gap-2">
        <Crest badge={question.subcategory.slice(0, 3).toUpperCase()} color="#e4e4e8" image={question.imageUrl} />
        <h3 className="text-sm font-medium leading-5">{question.title}</h3>
      </Link>
      <div className="space-y-1.5">
        {rows.map((outcome) =>
          match ? (
            <Link
              key={outcome.id}
              href={`/markets/${question.slug}?outcome=${outcome.id}`}
              className="relative flex h-9 items-center overflow-hidden rounded-lg bg-surface px-2 text-sm"
            >
              <span className="absolute inset-y-0 left-0" style={{ width: `${Math.min(100, outcome.priceTenths / 10)}%`, background: outcome.color, opacity: 0.9 }} />
              <span className="relative flex w-full items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <Crest badge={outcome.badge} color={outcome.color} image={outcome.imageUrl} />
                  <span className="truncate">{outcome.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2 font-medium">{formatPct(outcome.priceTenths)}</span>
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
      <div className="mt-3 flex items-center justify-between text-xs text-faint">
        <span>
          {question.source === "kalshi" ? "Kalshi" : "Polymarket"} · {formatVol(question.volumeMicro)} Vol.
        </span>
        <span className={`inline-flex items-center gap-1.5 ${question.status === "live" || question.live ? "text-[#ff6b6b]" : ""}`}>
          {question.status === "live" || question.live ? <span className="h-1.5 w-1.5 rounded-full bg-[#ff4d4d]" /> : null}
          <When iso={question.closesAt} status={question.status} live={question.live} />
        </span>
      </div>
    </article>
  );
}

export function CryptoCard({ question }: { question: QuestionView }) {
  const yes = question.outcomes.find((outcome) => /yes|up|above/i.test(outcome.name)) ?? question.outcomes[0];
  const no = question.outcomes.find((outcome) => outcome.id !== yes.id) ?? question.outcomes[1];
  const fast = question.frequency === "15m";
  return (
    <article className="rounded-2xl bg-card p-3.5">
      <div className="flex items-start justify-between gap-3">
        <Link href={`/markets/${question.slug}`} className="flex min-w-0 gap-2">
          <Crest badge={yes.badge} color={yes.color} image={yes.imageUrl || question.imageUrl} />
          <span>
            <h3 className="text-sm font-medium leading-5">{fast ? question.title.replace(/\?$/, "") : question.title}</h3>
            {fast && question.meta?.spot ? <p className="text-xs text-faint">Spot {question.meta.spot}</p> : null}
            {!fast ? <p className="text-xs text-[#3dd68c]">{formatPct(yes.priceTenths)} chance</p> : null}
          </span>
        </Link>
        {question.meta?.spot ? <span className="shrink-0 text-xs text-faint">{question.meta.spot}</span> : null}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <Link href={`/markets/${question.slug}?outcome=${yes.id}`} className="rounded-lg bg-surface px-3 py-2 text-center">
          {yes.name} {formatAsk(yes.priceTenths)}
        </Link>
        {no ? (
          <Link href={`/markets/${question.slug}?outcome=${no.id}`} className="rounded-lg bg-[#3a2428] px-3 py-2 text-center text-[#ffb4bc]">
            {no.name} {formatAsk(no.priceTenths)}
          </Link>
        ) : null}
      </div>
      <div className="mt-3 flex justify-between text-xs text-faint">
        <span>
          {question.source === "kalshi" ? "Kalshi" : "Polymarket"} · {formatVol(question.volumeMicro)} Vol.
        </span>
        <span className={`inline-flex items-center gap-1.5 ${question.status === "live" || question.live ? "text-[#ff6b6b]" : ""}`}>
          {question.status === "live" || question.live ? <span className="h-1.5 w-1.5 rounded-full bg-[#ff4d4d]" /> : null}
          <When iso={question.closesAt} status={question.status} live={question.live} />
        </span>
      </div>
    </article>
  );
}

export function LadderCard({ title, spot, rows }: { title: string; spot?: string; rows: QuestionView[] }) {
  const crest = rows[0]?.outcomes[0];
  return (
    <article className="rounded-2xl bg-card p-3.5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          {crest ? <Crest badge={crest.badge} color={crest.color} image={crest.imageUrl || rows[0]?.imageUrl} /> : null}
          {title} ___?
        </h3>
        {spot ? <span className="text-xs text-faint">{spot}</span> : null}
      </div>
      <div className="space-y-2">
        {rows.slice(0, 4).map((row) => {
          const yes = row.outcomes.find((outcome) => /yes|up|above/i.test(outcome.name)) ?? row.outcomes[0];
          return (
            <Link key={row.id} href={`/markets/${row.slug}?outcome=${yes.id}`} className="flex items-center justify-between rounded-lg bg-surface px-3 py-2 text-sm">
              <span>
                {row.meta?.direction === "down" ? "↓" : "↑"} {row.title}
              </span>
              <span>{formatPct(yes.priceTenths)}</span>
            </Link>
          );
        })}
      </div>
      <div className="mt-3 flex justify-between text-xs text-faint">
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
  const pill = "inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1.5";
  const venues = [
    { id: undefined, label: "All" },
    { id: "kalshi", label: "Kalshi" },
    { id: "polymarket", label: "Polymarket" },
  ] as const;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <div className="flex rounded-full bg-surface p-0.5" role="group" aria-label="Venue">
        {venues.map((item) => {
          const on = (query.venue ?? "") === (item.id ?? "");
          return (
            <Link
              key={item.label}
              href={href({ venue: item.id })}
              aria-pressed={on}
              className={`rounded-full px-3 py-1 text-sm ${on ? "bg-ink text-bg" : "text-muted"}`}
            >
              {item.label}
            </Link>
          );
        })}
      </div>
      <Link href={href({ rewards: query.rewards === "1" ? undefined : "1" })} className={query.rewards === "1" ? "rounded-full bg-ink px-3 py-1.5 text-bg" : pill}>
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
  return <span aria-hidden className="text-[10px] text-faint">▾</span>;
}

function candleDelta(outcomeId: string, candles: CandlePoint[]) {
  const hist = candles.filter((point) => point.outcomeId === outcomeId).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  if (hist.length < 2) return 0;
  return hist[hist.length - 1].priceTenths - hist[0].priceTenths;
}

function todayMovers(open: QuestionView[], featuredId: string | undefined, candles: CandlePoint[]) {
  const rest = open.filter((question) => question.id !== featuredId);
  const scored = rest.flatMap((question) => {
    const outcome = question.outcomes.find((item) => !/^(draw|field|other|yes|no)$/i.test(item.name)) ?? question.outcomes[0];
    if (!outcome) return [];
    return [{ question, outcome, delta: candleDelta(outcome.id, candles) }];
  });
  const rise = [...scored].sort((a, b) => b.delta - a.delta)[0];
  const drop = [...scored].sort((a, b) => a.delta - b.delta)[0];
  const traded = [...rest].sort((a, b) => b.volumeMicro - a.volumeMicro)[0];
  const rows: { label: string; slug: string; name: string; value: string; tone: "up" | "down" | "flat" }[] = [];
  if (rise && rise.delta > 5) {
    rows.push({
      label: "Biggest rise",
      slug: rise.question.slug,
      name: `${rise.outcome.name} to win`,
      value: `${formatPct(rise.outcome.priceTenths)}  +${Math.round(rise.delta / 10)}`,
      tone: "up",
    });
  }
  if (drop && drop.delta < -5 && drop.question.id !== rise?.question.id) {
    rows.push({
      label: "Biggest drop",
      slug: drop.question.slug,
      name: `${drop.outcome.name} to win`,
      value: `${formatPct(drop.outcome.priceTenths)}  ${Math.round(drop.delta / 10)}`,
      tone: "down",
    });
  }
  if (traded) {
    const top = traded.outcomes.find((item) => !/^(draw|field)$/i.test(item.name)) ?? traded.outcomes[0];
    rows.push({
      label: "Most traded",
      slug: traded.slug,
      name: top?.name === "Yes" ? traded.title : top?.name ?? traded.title,
      value: formatVol(traded.volumeMicro),
      tone: "flat",
    });
  }
  return rows.slice(0, 3);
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
  const open = questions.filter((question) => question.closesAt && Date.parse(question.closesAt) > Date.now());
  const featured = open.find((question) => question.featured) ?? open.find((question) => question.kind === "futures" || question.kind === "match");
  const slides = featured
    ? [
        featured,
        ...open.filter(
          (question) =>
            question.id !== featured.id &&
            question.title !== featured.title &&
            question.category === featured.category &&
            (question.kind === "match" || question.kind === "futures"),
        ),
      ].slice(0, 5)
    : [];
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [cycle, setCycle] = useState(0);
  const slide = slides[Math.min(index, Math.max(0, slides.length - 1))];

  useEffect(() => {
    if (slides.length < 2 || paused) return;
    const id = window.setInterval(() => {
      setIndex((value) => (value + 1) % slides.length);
    }, 6000);
    return () => window.clearInterval(id);
  }, [slides.length, paused, cycle]);

  function go(next: number) {
    setIndex(next);
    setCycle((value) => value + 1);
  }
  const series = slide
    ? colorSeries(
        slide.outcomes
          .filter((outcome) => !/^(other|field|draw|team [a-z0-9]+)$/i.test(outcome.name) && !/\b(other|another) team\b/i.test(outcome.name))
          .slice(0, 4)
          .map((outcome) => {
            const history =
              slide.id === featured?.id
                ? candles.filter((point) => point.outcomeId === outcome.id).map((point) => ({ ts: point.ts, priceTenths: point.priceTenths }))
                : [];
            return { name: outcome.name, color: outcome.color, live: outcome.priceTenths, points: history.length ? history : [outcome.priceTenths] };
          }),
      )
    : [];
  const grid = open.filter((question) => question.kind !== "threshold" || question.frequency === "15m");
  const movers = todayMovers(open, slide?.id, candles);

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-5">
      {slide ? (
        <section
          aria-label="Featured"
          className="grid items-start gap-4 lg:grid-cols-[280px_minmax(0,1fr)_300px]"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocusCapture={() => setPaused(true)}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
          }}
        >
          <div>
            <div className="mb-3 flex items-center gap-3">
              <Crest badge={slide.subcategory.slice(0, 3).toUpperCase()} color="#e4e4e8" image={slide.imageUrl} />
              <h1 aria-live="polite" className="text-[26px] font-semibold leading-tight tracking-tight">{slide.title}</h1>
            </div>
            <div className="space-y-2">
              {slide.outcomes
                .filter((outcome) => !/^(other|field|draw|team [a-z0-9]+)$/i.test(outcome.name) && !/\b(other|another) team\b/i.test(outcome.name))
                .slice(0, 4)
                .map((outcome) => (
                  <Link key={outcome.id} href={`/markets/${slide.slug}?outcome=${outcome.id}`} className="flex items-center gap-2 rounded-xl bg-card px-2.5 py-2 text-sm">
                    <span className="h-8 w-1 rounded-full" style={{ background: outcome.color }} />
                    <Crest badge={outcome.badge} color={outcome.color} image={outcome.imageUrl} />
                    <span className="min-w-0 flex-1 truncate">{outcome.name}</span>
                    <span className="text-base font-semibold">{formatPct(outcome.priceTenths)}</span>
                  </Link>
                ))}
            </div>
            <p className="mt-3 text-xs text-faint">
              {formatVol(slide.volumeMicro)} Vol. · <When iso={slide.closesAt} status={slide.status} live={slide.live} />
            </p>
          </div>
          <div>
            <div className="min-h-[240px]">
              <LiveChanceChart slug={slide.slug} series={series} compact />
            </div>
            {slides.length > 1 ? (
              <div className="mt-2 flex items-center justify-center gap-3">
                <button
                  type="button"
                  aria-label="Previous market"
                  onClick={() => go((index - 1 + slides.length) % slides.length)}
                  className="grid h-8 w-8 place-items-center rounded-full text-lg text-faint hover:bg-wash hover:text-ink"
                >
                  ‹
                </button>
                <div role="group" aria-label="Choose a featured market" className="flex gap-1.5">
                  {slides.map((item, dot) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={item.title}
                      aria-current={dot === index ? "true" : undefined}
                      onClick={() => go(dot)}
                      className={`h-1.5 rounded-full ${dot === index ? "w-4 bg-ink" : "w-1.5 bg-ink/20"}`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  aria-label="Next market"
                  onClick={() => go((index + 1) % slides.length)}
                  className="grid h-8 w-8 place-items-center rounded-full text-lg text-faint hover:bg-wash hover:text-ink"
                >
                  ›
                </button>
              </div>
            ) : null}
          </div>
          <aside className="space-y-3">
            <Link href={hot ? "/combo?preset=hot&category=sports" : "/combo?category=sports"} className="block rounded-2xl bg-card p-4">
              <div className="flex items-start justify-between">
                <p className="text-2xl font-semibold text-[#c4b6ff]">{hot ? `${hot.multiplier.toFixed(2)}x` : "Combo"}</p>
                <span className="grid h-7 w-7 place-items-center rounded-full bg-purple/15 text-[#c4b6ff]">+</span>
              </div>
              <p className="text-xs text-faint">Sports</p>
              <ul className="mt-3 space-y-1.5 text-sm">
                {(hot?.legs ?? []).map((leg) => (
                  <li key={`${leg.title}-${leg.name}`}>{leg.name === "Yes" ? leg.title : `${leg.name} to win`}</li>
                ))}
                {!hot ? <li className="text-faint">Build a multi-leg combo.</li> : null}
              </ul>
            </Link>
            <div className="rounded-2xl bg-card p-4">
              <p className="mb-2 text-xs text-faint">Today</p>
              <ul className="space-y-2">
                {movers.map((row) => (
                  <li key={`${row.label}-${row.slug}`}>
                    <Link href={`/markets/${row.slug}`} className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0">
                        <span className="block text-[11px] text-faint">{row.label}</span>
                        <span className="block truncate">{row.name}</span>
                      </span>
                      <span className={`shrink-0 ${row.tone === "up" ? "text-[#3dd68c]" : row.tone === "down" ? "text-[#ff6b6b]" : "text-muted"}`}>
                        {row.value}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <button type="button" onClick={openAuth} className="flex w-full items-center justify-between rounded-2xl bg-card px-4 py-3 text-sm">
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
        <p className="mt-10 text-center text-muted">{empty ?? "No markets match those filters."}</p>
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
    <Link href="/social" className="flex flex-col justify-between rounded-2xl bg-[radial-gradient(circle_at_80%_80%,#3a2a58_0%,var(--card)_55%)] p-4">
      <div>
        <p className="text-sm text-muted">Weekly Leaderboard</p>
        <p className="mt-2 text-3xl font-semibold">{formatUsd(PRIZE_POOL_MICRO, 0)}</p>
        <p className="text-sm text-muted">
          <Countdown iso={PRIZE_ENDS_AT} />
        </p>
      </div>
      <ol className="mt-6 flex items-end justify-center gap-3 text-center text-xs">
        {podium.map((leader, place) => (
          <li key={leader.name} className={place === 0 ? "order-2" : place === 1 ? "order-1" : "order-3"}>
            <span className="mx-auto grid h-9 w-9 place-items-center rounded-full bg-surface text-[11px]">{leader.name.slice(0, 2).toUpperCase()}</span>
            <span className="mt-1 block text-faint">{place + 1}</span>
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
