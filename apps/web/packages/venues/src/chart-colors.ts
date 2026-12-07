/** Spaced hues for overlaying chart lines on a dark board. Index 0–5 avoid adjacent warm pairs. */
export const CHART_LINE_COLORS = ["#7c6bff", "#3dd68c", "#5aa7ff", "#ff7ab6", "#c8e067", "#2ee6c7"] as const;

const PLACEHOLDER_HEX = "#2a2a30";
const MIN_SATURATION = 12;
const MIN_HUE_SEPARATION = 55;

export function chartLineColor(index: number) {
  return CHART_LINE_COLORS[index % CHART_LINE_COLORS.length];
}

function parseHex(hex: string): { r: number; g: number; b: number } | null {
  const raw = hex.trim();
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(raw);
  if (!match) return null;
  let digits = match[1];
  if (digits.length === 3) digits = digits.split("").map((ch) => ch + ch).join("");
  return {
    r: Number.parseInt(digits.slice(0, 2), 16),
    g: Number.parseInt(digits.slice(2, 4), 16),
    b: Number.parseInt(digits.slice(4, 6), 16),
  };
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hueDelta(left: number, right: number) {
  const delta = Math.abs(left - right) % 360;
  return delta > 180 ? 360 - delta : delta;
}

export function colorsClash(leftHex: string, rightHex: string) {
  const left = hexToHsl(leftHex);
  const right = hexToHsl(rightHex);
  if (!left || !right) return true;
  if (left.s < MIN_SATURATION || right.s < MIN_SATURATION) return false;
  return hueDelta(left.h, right.h) < MIN_HUE_SEPARATION;
}

function isUsableKitColor(hex: string) {
  if (hex.trim().toLowerCase() === PLACEHOLDER_HEX) return false;
  const hsl = hexToHsl(hex);
  return Boolean(hsl && hsl.s >= MIN_SATURATION);
}

function pickDistinctPaletteColor(chosen: string[]) {
  for (const color of CHART_LINE_COLORS) {
    if (!chosen.some((prev) => colorsClash(color, prev))) return color;
  }
  return chartLineColor(chosen.length);
}

export function colorSeries<T extends { color: string }>(items: T[]): T[] {
  const chosen: string[] = [];
  return items.map((item) => {
    const kit = item.color;
    let color =
      isUsableKitColor(kit) && !chosen.some((prev) => colorsClash(kit, prev)) ? kit : pickDistinctPaletteColor(chosen);
    chosen.push(color);
    return { ...item, color };
  });
}