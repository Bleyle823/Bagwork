"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { safeLogo } from "@/lib/logos";
import { formatWhen, formatCountdown } from "@/lib/time";
import type { LiveView } from "@/lib/types";

export function Crest({ badge, color, image }: { badge: string; color: string; image?: string | null }) {
  const logo = safeLogo(image);
  if (logo) {
    return <Image src={logo} alt="" width={24} height={24} unoptimized className="h-6 w-6 rounded-full object-cover" />;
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
    const tick = () => setNow(Date.now());
    const start = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(id);
    };
  }, []);
  return <span>{formatWhen(iso, status, live, now ?? Date.parse("2026-12-01T06:10:00Z"))}</span>;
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
