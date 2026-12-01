export function ChanceChart({
  series,
  height = 220,
}: {
  series: { color: string; name: string; points: number[] }[];
  height?: number;
}) {
  const width = 640;
  const pad = 16;
  const pathFor = (points: number[]) =>
    points
      .map((point, index) => {
        const x = pad + (index * (width - pad * 2)) / Math.max(1, points.length - 1);
        const y = pad + (1 - point / 1000) * (height - pad * 2);
        return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full" role="img" aria-label="Chance history">
      {[0.75, 0.5, 0.25, 0].map((grid) => (
        <g key={grid}>
          <line
            x1={pad}
            x2={width - pad}
            y1={pad + (1 - grid) * (height - pad * 2)}
            y2={pad + (1 - grid) * (height - pad * 2)}
            stroke="rgba(255,255,255,0.08)"
            strokeDasharray="3 5"
          />
          <text x={width - 8} y={pad + (1 - grid) * (height - pad * 2) + 4} fill="#8d8d98" fontSize="11" textAnchor="end">
            {Math.round(grid * 100)}%
          </text>
        </g>
      ))}
      {series.map((item) => (
        <path key={item.name} d={pathFor(item.points)} fill="none" stroke={item.color} strokeWidth="2.4" />
      ))}
    </svg>
  );
}
