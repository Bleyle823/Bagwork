export type Stamp = { ts: number; priceTenths: number };
export type ChartInput = number | { ts: string; priceTenths: number };

export function stampsFrom(points: ChartInput[], now = Date.now()): Stamp[] {
  const timed = points.flatMap((point) => {
    if (typeof point === "number") return [];
    const ts = Date.parse(point.ts);
    if (!Number.isFinite(ts)) return [];
    return [{ ts, priceTenths: point.priceTenths }];
  });
  if (timed.length > 0) return timed.sort((left, right) => left.ts - right.ts);
  const bare = points.filter((point): point is number => typeof point === "number");
  if (bare.length === 0) return [];
  const start = now - (bare.length - 1) * 60_000;
  return bare.map((priceTenths, index) => ({ ts: start + index * 60_000, priceTenths }));
}

/** The line ends on the price the ticket shows, so the chart and the percent agree. */
export function withLivePrice(stamps: Stamp[], priceTenths: number, now = Date.now()): Stamp[] {
  if (stamps.length === 0) {
    return [
      { ts: now - 24 * 60 * 60 * 1000, priceTenths },
      { ts: now, priceTenths },
    ];
  }
  const last = stamps[stamps.length - 1];
  if (last.priceTenths === priceTenths) return stamps;
  return [...stamps, { ts: Math.max(now, last.ts + 1), priceTenths }];
}

export function percent(tenths: number) {
  return Math.round(tenths / 10);
}

export function chanceSentence(name: string, stamps: Stamp[]) {
  const from = percent(stamps[0].priceTenths);
  const to = percent(stamps[stamps.length - 1].priceTenths);
  if (to > from) return `${name}: up from ${from}% to ${to}%`;
  if (to < from) return `${name}: down from ${from}% to ${to}%`;
  return `${name}: unchanged at ${to}%`;
}

export function frameChart(
  stamps: Stamp[],
  width: number,
  height: number,
  padX: number,
  padY: number,
  right: number,
  range?: { min: number; max: number },
) {
  const prices = stamps.map((point) => point.priceTenths);
  let min = range?.min ?? Math.min(...prices);
  let max = range?.max ?? Math.max(...prices);
  if (!range) {
    if (max - min < 20) {
      const mid = (min + max) / 2;
      min = mid - 10;
      max = mid + 10;
    }
    min = Math.max(0, min - 8);
    max = Math.min(1000, max + 8);
  }
  if (max <= min) max = min + 1;
  const t0 = stamps[0].ts;
  const t1 = Math.max(stamps[stamps.length - 1].ts, t0 + 1);
  const innerW = width - padX * 2 - right;
  const innerH = height - padY * 2;
  const dots = stamps.map((point) => ({
    x: padX + ((point.ts - t0) / (t1 - t0)) * innerW,
    y: padY + (1 - (point.priceTenths - min) / (max - min)) * innerH,
  }));
  const steps = range ? [max, (max * 2) / 3, max / 3, min] : [max, (max + min) / 2, min];
  const ticks = steps.map((price) => ({
    y: padY + (1 - (price - min) / (max - min)) * innerH,
    label: `${Math.round(price / 10)}%`,
  }));
  return { dots, ticks, min, max };
}

export type BookLevel = { price: number; qty: number };

export function stackBook(levels: BookLevel[], side: "ask" | "bid") {
  const ordered = [...levels].sort((left, right) => (side === "ask" ? left.price - right.price : right.price - left.price));
  let running = 0;
  const stacked = ordered.map((level) => {
    const row = Math.round((level.qty * level.price) / 1000);
    running += row;
    return { price: level.price, qty: level.qty, total: running };
  });
  const peak = Math.max(1, ...stacked.map((row) => row.qty));
  return stacked.map((row) => ({ ...row, depth: row.qty / peak }));
}
