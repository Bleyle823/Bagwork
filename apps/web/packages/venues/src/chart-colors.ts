/** Spaced hues for overlaying chart lines on a dark board. Index 0–5 avoid adjacent warm pairs. */
export const CHART_LINE_COLORS = ["#7c6bff", "#3dd68c", "#5aa7ff", "#ff7ab6", "#c8e067", "#2ee6c7"] as const;

export function chartLineColor(index: number) {
  return CHART_LINE_COLORS[index % CHART_LINE_COLORS.length];
}

export function colorSeries<T extends { color: string }>(items: T[]): T[] {
  return items.map((item, index) => ({ ...item, color: chartLineColor(index) }));
}
