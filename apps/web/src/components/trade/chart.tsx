"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { chanceSentence, frameChart, stampsFrom, withLivePrice, type ChartInput } from "@/lib/odds";
import { chartLineColor } from "@bagwork/venues/chart-colors";

type Series = { color: string; name: string; points: ChartInput[]; live?: number };

function pathFor(points: number[], width: number, height: number, padX: number, padY: number, right = 0) {
  return points.map((point, index) => {
    const x = padX + (index * (width - padX * 2 - right)) / Math.max(1, points.length - 1);
    const y = padY + (1 - point / 1000) * (height - padY * 2);
    return { x, y };
  });
}

function stepPath(dots: { x: number; y: number }[]) {
  if (dots.length === 0) return "";
  let path = `M${dots[0].x.toFixed(1)},${dots[0].y.toFixed(1)}`;
  for (let index = 1; index < dots.length; index += 1) {
    path += ` H${dots[index].x.toFixed(1)} V${dots[index].y.toFixed(1)}`;
  }
  return path;
}

const SKELETON_LEVELS = [
  [620, 580, 610, 540, 570, 530, 560],
  [380, 410, 360, 400, 370, 430, 390],
  [240, 210, 250, 200, 230, 180, 220],
];

function defaultTicks(height: number, padY: number) {
  return [0, 250, 500, 750, 1000].map((value) => ({
    label: `${value / 10}%`,
    y: padY + (1 - value / 1000) * (height - padY * 2),
  }));
}

export function ChanceChart({
  series,
  height = 220,
  compact = false,
  loading = false,
}: {
  series: Series[];
  height?: number;
  labels?: string[];
  compact?: boolean;
  loading?: boolean;
}) {
  const width = 640;
  const padX = 12;
  const padY = 18;
  const livePeak = Math.max(0, ...series.map((item) => item.live ?? lastPrice(item.points)));
  const range = livePeak > 0 && livePeak <= 400 ? { min: 0, max: 300 } : undefined;
  const right = compact ? 72 : 150;
  const drawn = series.map((item) => {
    const stamps = withLivePrice(stampsFrom(item.points), item.live ?? lastPrice(item.points));
    return { ...item, stamps, frame: frameChart(stamps, width, height, padX, padY, right, range) };
  });
  const label = loading ? "Loading chance history" : drawn.map((item) => chanceSentence(item.name, item.stamps)).join(". ");
  const [hover, setHover] = useState<{ x: number; y: number; rows: { name: string; color: string; pct: number; y: number }[] } | null>(null);
  const [drawId, setDrawId] = useState(0);
  const [inset, setInset] = useState(100);
  const [labelOpacity, setLabelOpacity] = useState(0);
  const wasLoading = useRef(loading);
  useEffect(() => {
    if (wasLoading.current && !loading) setDrawId((value) => value + 1);
    wasLoading.current = loading;
  }, [loading]);
  useEffect(() => {
    if (loading) {
      setInset(100);
      setLabelOpacity(0);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setInset(0);
      setLabelOpacity(1);
      return;
    }
    setInset(100);
    setLabelOpacity(0);
    let start: number | null = null;
    let frame = 0;
    const duration = 2000;
    function tick(now: number) {
      if (start === null) start = now;
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setInset(100 * (1 - eased));
      setLabelOpacity(t < 0.62 ? 0 : Math.min(1, (t - 0.62) / 0.28));
      if (t < 1) frame = window.requestAnimationFrame(tick);
    }
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [loading, drawId]);
  const plotWidth = width - padX * 2 - right;
  const ticks = drawn[0]?.frame.ticks?.length ? drawn[0].frame.ticks : defaultTicks(height, padY);
  const skeletonCount = Math.max(2, Math.min(3, series.length || 2));

  function onMove(event: MouseEvent<SVGSVGElement>) {
    const svg = event.currentTarget;
    const box = svg.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * width;
    const clamped = Math.max(padX, Math.min(width - right - padX, x));
    const rows = drawn.map((item) => {
      const dots = item.frame.dots;
      if (dots.length === 0) return { name: item.name, color: item.color, pct: 0, y: padY };
      let nearest = dots[0];
      let best = Math.abs(dots[0].x - clamped);
      for (const dot of dots) {
        const gap = Math.abs(dot.x - clamped);
        if (gap < best) {
          best = gap;
          nearest = dot;
        }
      }
      const index = Math.max(0, dots.indexOf(nearest));
      const stamp = item.stamps[Math.min(index, item.stamps.length - 1)];
      return { name: item.name, color: item.color, pct: Math.round((stamp?.priceTenths ?? 0) / 10), y: nearest.y };
    });
    setHover({ x: clamped, y: rows[0]?.y ?? padY, rows });
  }

  return (
    <div className="h-full w-full">
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-full w-full cursor-crosshair"
      role="img"
      aria-busy={loading}
      aria-label={label || "Chance history"}
      onMouseMove={loading ? undefined : onMove}
      onMouseLeave={() => setHover(null)}
    >
      {ticks.map((tick, index) => (
        <g key={`${tick.label}-${index}`}>
          <line x1={padX} x2={width - 36} y1={tick.y} y2={tick.y} stroke="var(--grid)" strokeDasharray="2 6" />
          <text x={width - 6} y={tick.y + 4} fill="var(--faint)" fontSize="12" textAnchor="end">
            {tick.label}
          </text>
        </g>
      ))}
      {loading
        ? SKELETON_LEVELS.slice(0, skeletonCount).map((points, index) => (
            <path
              key={`skeleton-${index}`}
              className="chart-skeleton"
              d={stepPath(pathFor(points, width, height, padX, padY, right))}
              fill="none"
              stroke={chartLineColor(index)}
              strokeWidth="2.2"
              opacity={0.45}
            />
          ))
        : (
            <>
              <defs>
                <clipPath id={`chart-wipe-${drawId}`}>
                  <rect x="0" y="0" width={((100 - inset) / 100) * width} height={height} />
                </clipPath>
              </defs>
              <g clipPath={`url(#chart-wipe-${drawId})`}>
                {drawn.map((item) => (
                  <path
                    key={`${item.name}-line`}
                    d={stepPath(item.frame.dots)}
                    fill="none"
                    stroke={item.color}
                    strokeWidth={hover?.rows.some((row) => row.name === item.name) ? 3.1 : 2.2}
                    opacity={!hover || hover.rows.some((row) => row.name === item.name) ? 1 : 0.35}
                  />
                ))}
              </g>
            </>
          )}
      {!loading ? (
        <g style={{ opacity: labelOpacity }}>
          {placeEndLabels(drawn).map((item) => (
            <g key={item.name}>
              <circle cx={item.x} cy={item.dotY} r="3.5" fill={item.color} />
              {compact ? (
                <text x={item.x + 10} y={item.labelY + 4} fill={item.color} fontSize="12" fontWeight="700">
                  {item.pct}%
                </text>
              ) : (
                <>
                  <text x={item.x + 10} y={item.labelY - 4} fill={item.color} fontSize="11" fontWeight="600">
                    {item.short}
                  </text>
                  <text x={item.x + 10} y={item.labelY + 10} fill={item.color} fontSize="12" fontWeight="700">
                    {item.pct}%
                  </text>
                </>
              )}
            </g>
          ))}
        </g>
      ) : null}
      {axisTimes(drawn[0]?.stamps ?? []).map((tick, index, all) => (
        <text key={`axis-${index}-${tick}`} x={padX + (index * (width - padX * 2 - 48)) / Math.max(1, all.length - 1)} y={height - 2} fill="var(--faint)" fontSize="11">
          {tick}
        </text>
      ))}
      {hover && !loading ? (
        <g>
          <line x1={hover.x} x2={hover.x} y1={padY} y2={height - 16} stroke="var(--ink)" strokeOpacity="0.25" />
          {hover.rows.map((row, index) => (
            <g key={row.name}>
              <circle cx={hover.x} cy={row.y} r="4.5" fill={row.color} stroke="var(--card)" strokeWidth="1.5" />
              <text x={hover.x + 8} y={18 + index * 16} fill={row.color} fontSize="12" fontWeight="700">
                {row.name}: {row.pct}%
              </text>
            </g>
          ))}
        </g>
      ) : null}
      <rect x={padX} y={0} width={Math.max(1, plotWidth)} height={height} fill="transparent" />
    </svg>
    </div>
  );
}

function shortName(name: string) {
  const trimmed = name.replace(/\s+(FC|CF)$/i, "").trim();
  if (trimmed.length <= 22) return trimmed;
  const parts = trimmed.split(/\s+/);
  return parts.slice(-2).join(" ");
}

function placeEndLabels(drawn: { name: string; color: string; stamps: { priceTenths: number }[]; frame: { dots: { x: number; y: number }[] } }[]) {
  const rows = drawn.map((item) => {
    const last = item.frame.dots[item.frame.dots.length - 1] ?? { x: 0, y: 0 };
    return {
      name: item.name,
      short: shortName(item.name),
      color: item.color,
      x: last.x,
      dotY: last.y,
      labelY: last.y,
      pct: Math.round(item.stamps[item.stamps.length - 1].priceTenths / 10),
    };
  });
  rows.sort((left, right) => left.dotY - right.dotY);
  for (let index = 1; index < rows.length; index += 1) {
    const gap = rows[index].labelY - rows[index - 1].labelY;
    if (gap < 18) rows[index].labelY = rows[index - 1].labelY + 18;
  }
  return rows;
}

function lastPrice(points: ChartInput[]) {
  const last = points.at(-1);
  if (typeof last === "number") return last;
  return last?.priceTenths ?? 500;
}

function axisTimes(stamps: { ts: number }[]) {
  if (stamps.length === 0) return [];
  const first = stamps[0];
  const last = stamps[stamps.length - 1];
  const picks = stamps.length < 3 ? stamps : [first, stamps[Math.floor(stamps.length / 2)], last];
  const span = last.ts - first.ts;
  const dates = span > 36 * 60 * 60 * 1000;
  return picks.map((point) =>
    new Intl.DateTimeFormat("en-US", dates ? { month: "short", day: "numeric" } : { hour: "numeric", minute: "2-digit" }).format(new Date(point.ts)),
  );
}

export function PnlChart({
  points,
  color = "#3dd68c",
  height = 72,
}: {
  points: number[];
  color?: string;
  height?: number;
}) {
  const width = 520;
  const series = points.length ? points : [500, 500, 500, 500];
  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = Math.max(1, max - min);
  const d = series
    .map((point, index) => {
      const x = (index * width) / Math.max(1, series.length - 1);
      const y = height - ((point - min) / span) * (height - 8) - 4;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full" role="img" aria-label="Profit and loss">
      <path d={`${d} L${width},${height} L0,${height} Z`} fill={color} opacity="0.16" />
      <path d={d} fill="none" stroke={color} strokeWidth="1.5" />
    </svg>
  );
}

export function PositionChart({
  points,
  labels = ["3:00 AM", "9:00 AM", "3:00 PM"],
  color = "#2ee6c7",
}: {
  points: number[];
  labels?: string[];
  color?: string;
}) {
  const width = 520;
  const height = 160;
  const padX = 16;
  const padY = 16;
  const rails = [0.75, 0.5, 0.25, 0];
  const series = points.length ? points : [500, 500, 500, 500];
  const dots = pathFor(series, width, height, padX, padY, 36);
  const marker = dots[Math.min(dots.length - 1, Math.floor(dots.length / 2))];

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full" role="img" aria-label="Position history">
      {rails.map((grid) => (
        <g key={grid}>
          <line
            x1={padX}
            x2={width - 44}
            y1={padY + (1 - grid) * (height - padY * 2 - 16)}
            y2={padY + (1 - grid) * (height - padY * 2 - 16)}
            stroke="var(--grid)"
            strokeDasharray="2 6"
          />
          <text x={width - 4} y={padY + (1 - grid) * (height - padY * 2 - 16) + 4} fill="var(--faint)" fontSize="11" textAnchor="end">
            {Math.round(grid * 100)}
          </text>
        </g>
      ))}
      <path d={stepPath(dots)} fill="none" stroke={color} strokeWidth="2.2" />
      <circle cx={marker.x} cy={marker.y} r="8" fill="var(--card)" stroke={color} />
      <text x={marker.x} y={marker.y + 3} fill={color} fontSize="9" textAnchor="middle">1</text>
      {labels.map((label, index, all) => (
        <text key={label} x={padX + (index * (width - 80)) / Math.max(1, all.length - 1)} y={height - 2} fill="var(--faint)" fontSize="11">
          {label}
        </text>
      ))}
    </svg>
  );
}
