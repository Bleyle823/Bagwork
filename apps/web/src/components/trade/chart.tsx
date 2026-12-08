"use client";

import { useEffect, useId, useState, type MouseEvent } from "react";
import { chanceSentence, frameChart, stampsFrom, withLivePrice, type ChartInput } from "@/lib/odds";

type Series = { id?: string; color: string; name: string; points: ChartInput[]; live?: number };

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

export function ChanceChart({
  series,
  height = 220,
  compact = false,
}: {
  series: Series[];
  height?: number;
  labels?: string[];
  compact?: boolean;
}) {
  const width = 640;
  const padX = 12;
  const padY = 18;
  const livePeak = Math.max(0, ...series.map((item) => item.live ?? lastPrice(item.points)));
  const range = livePeak > 0 && livePeak <= 400 ? { min: 0, max: 300 } : undefined;
  const right = compact ? 72 : 150;
  const drawn = series.map((item, index) => {
    const stamps = withLivePrice(stampsFrom(item.points), item.live ?? lastPrice(item.points));
    return { ...item, key: item.id ?? `${index}-${item.name}`, stamps, frame: frameChart(stamps, width, height, padX, padY, right, range) };
  });
  const label = drawn.map((item) => chanceSentence(item.name, item.stamps)).join(". ");
  const [hover, setHover] = useState<{ x: number; y: number; rows: { key: string; name: string; color: string; pct: number; y: number }[] } | null>(null);
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const id = window.setTimeout(() => setIntro(false), 900);
    return () => window.clearTimeout(id);
  }, []);
  const plotWidth = width - padX * 2 - right;

  function onMove(event: MouseEvent<SVGSVGElement>) {
    const svg = event.currentTarget;
    const box = svg.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * width;
    const clamped = Math.max(padX, Math.min(width - right - padX, x));
    const rows = drawn.map((item) => {
      const dots = item.frame.dots;
      if (dots.length === 0) return { key: item.key, name: item.name, color: item.color, pct: 0, y: padY };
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
      return { key: item.key, name: item.name, color: item.color, pct: Math.round((stamp?.priceTenths ?? 0) / 10), y: nearest.y };
    });
    setHover({ x: clamped, y: rows[0]?.y ?? padY, rows });
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-full w-full cursor-crosshair"
      role="img"
      aria-label={label || "Chance history"}
      onMouseMove={onMove}
      onMouseLeave={() => setHover(null)}
    >
      {(drawn[0]?.frame.ticks ?? []).map((tick, index) => (
        <g key={`${tick.label}-${index}`}>
          <line x1={padX} x2={width - 36} y1={tick.y} y2={tick.y} stroke="rgba(255,255,255,0.16)" strokeDasharray="2 6" />
          <text x={width - 6} y={tick.y + 4} fill="#8d8d98" fontSize="12" textAnchor="end">
            {tick.label}
          </text>
        </g>
      ))}
      {drawn.map((item) => (
        <path
          key={item.key}
          className={intro ? "chart-draw" : undefined}
          pathLength={1}
          d={stepPath(item.frame.dots)}
          fill="none"
          stroke={item.color}
          strokeWidth={hover?.rows.some((row) => row.key === item.key) ? 3.1 : 2.2}
          opacity={!hover || hover.rows.some((row) => row.key === item.key) ? 1 : 0.35}
        />
      ))}
      {placeEndLabels(drawn).map((item) => (
        <g key={item.key}>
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
      {axisTimes(drawn[0]?.stamps ?? []).map((tick, index, all) => (
        <text key={`${tick}-${index}`} x={padX + (index * (width - padX * 2 - 48)) / Math.max(1, all.length - 1)} y={height - 2} fill="#8d8d98" fontSize="11">
          {tick}
        </text>
      ))}
      {hover ? (
        <g>
          <line x1={hover.x} x2={hover.x} y1={padY} y2={height - 16} stroke="rgba(255,255,255,0.45)" />
          {hover.rows.map((row, index) => (
            <g key={row.key}>
              <circle cx={hover.x} cy={row.y} r="4.5" fill={row.color} stroke="#1a1a1a" strokeWidth="1.5" />
              <text x={hover.x + 8} y={18 + index * 16} fill={row.color} fontSize="12" fontWeight="700">
                {row.name}: {row.pct}%
              </text>
            </g>
          ))}
        </g>
      ) : null}
      <rect x={padX} y={0} width={Math.max(1, plotWidth)} height={height} fill="transparent" />
    </svg>
  );
}

function shortName(name: string) {
  const trimmed = name.replace(/\s+(FC|CF)$/i, "").trim();
  if (trimmed.length <= 22) return trimmed;
  const parts = trimmed.split(/\s+/);
  return parts.slice(-2).join(" ");
}

function placeEndLabels(drawn: { key: string; name: string; color: string; stamps: { priceTenths: number }[]; frame: { dots: { x: number; y: number }[] } }[]) {
  const rows = drawn.map((item) => {
    const last = item.frame.dots[item.frame.dots.length - 1] ?? { x: 0, y: 0 };
    return {
      key: item.key,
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

const LOADING_SERIES = [
  { color: "#9a9aa6", levels: [0.22, 0.22, 0.38, 0.38, 0.52, 0.52, 0.7, 0.7] },
  { color: "#6e6e78", levels: [0.72, 0.72, 0.58, 0.58, 0.46, 0.46, 0.28, 0.28] },
];

function loadingPath(levels: number[], width: number, height: number, right: number) {
  const padX = 12;
  const padY = 18;
  const plotW = width - padX * 2 - right;
  const plotH = height - padY * 2;
  return levels
    .map((level, index) => {
      const x = padX + (index * plotW) / Math.max(1, levels.length - 1);
      const y = padY + (1 - level) * plotH;
      return index === 0 ? `M${x.toFixed(1)} ${y.toFixed(1)}` : `H${x.toFixed(1)} V${y.toFixed(1)}`;
    })
    .join(" ");
}

function useGlowMotion() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setOn(!query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  return on;
}

export function ChartLoading({ height = 250, compact = false }: { height?: number; compact?: boolean }) {
  const filterId = `chart-line-glow${useId().replace(/:/g, "")}`;
  const glow = useGlowMotion();
  const width = 640;
  const right = compact ? 72 : 150;
  const padX = 12;
  const padY = 18;
  return (
    <div className="relative w-full overflow-hidden" style={{ height }} aria-busy="true" aria-label="Loading chart">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full" aria-hidden>
        <defs>
          <filter id={filterId} x="-12%" y="-40%" width="124%" height="180%">
            <feGaussianBlur stdDeviation="0.6" result="blur">
              {glow ? <animate attributeName="stdDeviation" values="1.4;3.2;1.4" dur="1.6s" repeatCount="indefinite" calcMode="spline" keyTimes="0;0.5;1" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" /> : null}
            </feGaussianBlur>
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="blur" />
            </feMerge>
          </filter>
        </defs>
        {[0.2, 0.5, 0.8].map((level) => {
          const y = padY + (1 - level) * (height - padY * 2);
          return <line key={level} x1={padX} x2={width - 36} y1={y} y2={y} stroke="rgba(255,255,255,0.1)" strokeDasharray="2 6" />;
        })}
        {LOADING_SERIES.map((line) => {
          const d = loadingPath(line.levels, width, height, right);
          return (
            <g key={line.color}>
              <path className="chart-line-glow" d={d} fill="none" stroke={line.color} strokeWidth="2.2" filter={`url(#${filterId})`} strokeLinejoin="round" strokeLinecap="round" />
              <path d={d} fill="none" stroke={line.color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
            </g>
          );
        })}
      </svg>
    </div>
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
            stroke="rgba(255,255,255,0.16)"
            strokeDasharray="2 6"
          />
          <text x={width - 4} y={padY + (1 - grid) * (height - padY * 2 - 16) + 4} fill="#8d8d98" fontSize="11" textAnchor="end">
            {Math.round(grid * 100)}
          </text>
        </g>
      ))}
      <path d={stepPath(dots)} fill="none" stroke={color} strokeWidth="2.2" />
      <circle cx={marker.x} cy={marker.y} r="8" fill="#141418" stroke={color} />
      <text x={marker.x} y={marker.y + 3} fill={color} fontSize="9" textAnchor="middle">1</text>
      {labels.map((label, index, all) => (
        <text key={label} x={padX + (index * (width - 80)) / Math.max(1, all.length - 1)} y={height - 2} fill="#8d8d98" fontSize="11">
          {label}
        </text>
      ))}
    </svg>
  );
}
