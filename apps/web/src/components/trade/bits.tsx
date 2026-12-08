"use client";

import { useEffect, useState } from "react";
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
