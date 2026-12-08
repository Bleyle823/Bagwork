"use client";

import { useEffect, useState } from "react";
import { explorerTx } from "@/lib/explorer";
import { safeLogo } from "@/lib/logos";
import { formatQuote } from "@/lib/money";
import { formatWhen, formatCountdown } from "@/lib/time";
import type { LiveView } from "@/lib/types";
import { useOdds } from "./odds-pref";

export function ShareButton() {
  return (
    <button
      type="button"
      aria-label="Share"
      className="ml-auto inline-flex h-8 items-center gap-1 rounded-full px-2 text-sm text-[#9a9aa6] hover:bg-white/5"
      onClick={() => navigator.clipboard.writeText(window.location.href).catch(() => undefined)}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
        <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v14" />
      </svg>
      Share
    </button>
  );
}

export function Crest({ badge, color, image, size = 24 }: { badge: string; color: string; image?: string | null; size?: number }) {
  const logo = safeLogo(image);
  const [broken, setBroken] = useState(false);
  if (logo && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={logo} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} onError={() => setBroken(true)} />
    );
  }
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full px-1 text-[9px] font-semibold text-white"
      style={{ background: color, width: size, height: size }}
    >
      {badge.slice(0, 4)}
    </span>
  );
}

export function LegTimeline({
  legs,
}: {
  legs: { title?: string; name: string; priceTenths: number; color: string; badge: string; imageUrl?: string | null }[];
}) {
  const [odds] = useOdds();
  return (
    <ol className="relative ml-1 border-l border-white/15">
      {legs.map((leg, index) => (
        <li key={`${leg.name}-${index}`} className="relative pb-3 pl-4 last:pb-0">
          <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#d7d7de]" />
          {leg.title ? <p className="truncate text-[11px] text-[#8d8d98]">{leg.title}</p> : null}
          <div className="mt-1 flex items-center gap-2">
            <Crest badge={leg.badge} color={leg.color} image={leg.imageUrl} />
            <span className="min-w-0 flex-1 truncate text-sm">{leg.name}</span>
            <span className="text-sm tabular-nums">{formatQuote(leg.priceTenths, odds)}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function When({
  iso,
  status,
  live,
}: {
  iso: string | null;
  status: string;
  live?: LiveView | null;
}) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);
  // First paint must match the server. Date.now() here differs by the SSR duration and retriggers hydration.
  return <span suppressHydrationWarning>{now == null ? "\u00a0" : formatWhen(iso, status, live, now)}</span>;
}

export function Countdown({ iso }: { iso: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);
  return <span suppressHydrationWarning>{now == null ? "\u00a0" : formatCountdown(iso, now)}</span>;
}

export function BetSuccess({
  detail,
  signature,
  onDone,
}: {
  detail: string;
  signature: string | null;
  onDone: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const href = explorerTx(signature);
  return (
    <div className="flex flex-col items-center px-1 py-6 text-center" role="status">
      <span className="grid h-16 w-16 place-items-center rounded-full bg-[#3dd68c] text-[#062114]" aria-hidden>
        <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5 10 17.5 19 7.5" />
        </svg>
      </span>
      <p className="mt-4 text-lg font-semibold">Bet placed</p>
      <p className="mt-1 text-sm text-[#9a9aa6]">{detail}</p>
      {signature ? (
        <div className="mt-4 w-full rounded-xl bg-black/30 px-3 py-3 text-left">
          <p className="text-xs text-[#8d8d98]">Transaction hash</p>
          <p className="mt-1 break-all font-mono text-xs text-[#ececf1]">{signature}</p>
          <div className="mt-2 flex gap-4 text-sm">
            <button
              type="button"
              className="text-[#c4b6ff]"
              onClick={() => {
                void navigator.clipboard.writeText(signature).then(
                  () => setCopied(true),
                  () => setCopied(false),
                );
              }}
            >
              {copied ? "Copied" : "Copy hash"}
            </button>
            {href ? (
              <a href={href} target="_blank" rel="noreferrer" className="text-[#c4b6ff]">
                View on explorer
              </a>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="mt-4 text-sm text-[#9a9aa6]">The bet was recorded without an on-chain signature.</p>
      )}
      <button type="button" onClick={onDone} className="mt-5 w-full rounded-xl bg-[#7c6bff] py-3 font-medium text-white">
        Done
      </button>
    </div>
  );
}
