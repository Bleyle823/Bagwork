import { chanceSentence, frameChart, stampsFrom, withLivePrice, type ChartInput } from "@/lib/odds";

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

export function ChanceChart({
  series,
  height = 220,
}: {
  series: Series[];
  height?: number;
  labels?: string[];
}) {
  const width = 640;
  const padX = 28;
  const padY = 18;
  const drawn = series.map((item) => {
    const stamps = withLivePrice(stampsFrom(item.points), item.live ?? lastPrice(item.points));
    return { ...item, stamps, frame: frameChart(stamps, width, height, padX, padY, 48) };
  });
  const label = drawn.map((item) => chanceSentence(item.name, item.stamps)).join(". ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full" role="img" aria-label={label || "Chance history"}>
      {(drawn[0]?.frame.ticks ?? []).map((tick, index) => (
        <g key={`${tick.label}-${index}`}>
          <line x1={padX} x2={width - 56} y1={tick.y} y2={tick.y} stroke="rgba(255,255,255,0.16)" strokeDasharray="2 6" />
          <text x={width - 6} y={tick.y + 4} fill="#8d8d98" fontSize="12" textAnchor="end">
            {tick.label}
          </text>
        </g>
      ))}
      {drawn.map((item) => {
        const last = item.frame.dots[item.frame.dots.length - 1];
        const pct = Math.round(item.stamps[item.stamps.length - 1].priceTenths / 10);
        return (
          <g key={item.name}>
            <path d={stepPath(item.frame.dots)} fill="none" stroke={item.color} strokeWidth="2.2" />
            <text x={last.x + 8} y={last.y - 16} fill={item.color} fontSize="11" fontWeight="600">
              {item.name}
            </text>
            <circle cx={last.x} cy={last.y} r="3.5" fill={item.color} />
            <text x={last.x + 10} y={last.y + 4} fill={item.color} fontSize="12" fontWeight="700">
              {pct}%
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function lastPrice(points: ChartInput[]) {
  const last = points.at(-1);
  if (typeof last === "number") return last;
  return last?.priceTenths ?? 500;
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
