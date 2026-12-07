"use client";

import { useEffect, useState } from "react";
import { safeLogo } from "@/lib/logos";
import { formatWhen, formatCountdown } from "@/lib/time";
import type { LiveView } from "@/lib/types";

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

export function Crest({ badge, color, image }: { badge: string; color: string; image?: string | null }) {
  const logo = safeLogo(image);
  const [broken, setBroken] = useState(false);
  if (logo && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={logo} alt="" width={24} height={24} className="h-6 w-6 rounded-full object-cover" onError={() => setBroken(true)} />
    );
  }
  return (
    <span
      className="inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[9px] font-semibold text-white"
      style={{ background: color }}
    >
      {badge.slice(0, 4)}
    </span>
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
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  if (now === null) {
    return (
      <span suppressHydrationWarning>
        {iso
          ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(iso))
          : "Open"}
      </span>
    );
  }
  return <span>{formatWhen(iso, status, live, now)}</span>;
}

export function Countdown({ iso }: { iso: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const start = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 60_000);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(id);
    };
  }, []);
  return <span>{formatCountdown(iso, now ?? Date.parse("2026-12-01T06:10:00Z"))}</span>;
}
