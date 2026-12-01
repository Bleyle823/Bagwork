type Series = { color: string; name: string; points: number[] };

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
  labels,
}: {
  series: Series[];
  height?: number;
  labels?: string[];
}) {
  const width = 640;
  const padX = 28;
  const padY = 18;
  const rails = [0.4, 0.2];
  const drawn = series.map((item) => ({ ...item, dots: pathFor(item.points.length ? item.points : [500], width, height, padX, padY, 36) }));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full" role="img" aria-label="Chance history">
      {rails.map((grid) => (
        <g key={grid}>
          <line
            x1={padX}
            x2={width - 52}
            y1={padY + (1 - grid) * (height - padY * 2)}
            y2={padY + (1 - grid) * (height - padY * 2)}
            stroke="rgba(255,255,255,0.16)"
            strokeDasharray="2 6"
          />
          <text x={width - 6} y={padY + (1 - grid) * (height - padY * 2) + 4} fill="#8d8d98" fontSize="12" textAnchor="end">
            {Math.round(grid * 100)}%
          </text>
        </g>
      ))}
      {drawn.map((item) => {
        const last = item.dots[item.dots.length - 1];
        const pct = Math.round((item.points.at(-1) ?? 500) / 10);
        return (
          <g key={item.name}>
            <path d={stepPath(item.dots)} fill="none" stroke={item.color} strokeWidth="2.2" />
            <circle cx={last.x} cy={last.y} r="4.5" fill={item.color} />
            <rect x={last.x + 8} y={last.y - 10} width="42" height="18" rx="9" fill="#141418" stroke={item.color} />
            <text x={last.x + 29} y={last.y + 3} fill={item.color} fontSize="11" textAnchor="middle" fontWeight="600">
              {pct}%
            </text>
          </g>
        );
      })}
      {(labels ?? ["Nov 30", "Dec 1"]).map((label, index, all) => (
        <text key={label} x={padX + (index * (width - 80)) / Math.max(1, all.length - 1)} y={height - 2} fill="#8d8d98" fontSize="11">
          {label}
        </text>
      ))}
    </svg>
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
