export const USDC = 1_000_000;

export function dollarsToMicro(dollars: number): number {
  if (!Number.isFinite(dollars)) throw new Error("Enter a dollar amount.");
  return Math.round(dollars * USDC);
}

export function formatUsd(micro: number, digits = 2): string {
  const n = micro / USDC;
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatVol(micro: number): string {
  const n = micro / USDC;
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return `$${m >= 10 ? Math.round(m) : m.toFixed(1)}M`;
  }
  if (n >= 1_000) return `$${Math.round(n / 1_000)}K`;
  return `$${Math.round(n)}`;
}

export function formatAsk(tenths: number): string {
  return `${(tenths / 10).toFixed(1)}c`;
}

export function formatPct(tenths: number): string {
  return `${Math.round(tenths / 10)}%`;
}

export function formatAmerican(tenths: number): string {
  const p = Math.min(0.99, Math.max(0.01, tenths / 1000));
  if (p >= 0.5) return `-${Math.round((p / (1 - p)) * 100)}`;
  return `+${Math.round(((1 - p) / p) * 100)}`;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x || 1;
}

/** UK fractional odds from the same price tenths as formatAmerican. 640 tenths (64¢) is 9/16. */
export function formatFractional(tenths: number): string {
  const price = Math.min(990, Math.max(10, Math.round(tenths)));
  let num = 1000 - price;
  let den = price;
  const divisor = gcd(num, den);
  num /= divisor;
  den /= divisor;
  if (den > 20) {
    const ratio = num / den;
    let bestN = num;
    let bestD = den;
    let bestErr = Infinity;
    for (let candidate = 1; candidate <= 16; candidate++) {
      const next = Math.max(1, Math.round(ratio * candidate));
      const err = Math.abs(next / candidate - ratio);
      if (err < bestErr) {
        bestErr = err;
        bestN = next;
        bestD = candidate;
      }
    }
    const reduced = gcd(bestN, bestD);
    num = bestN / reduced;
    den = bestD / reduced;
  }
  return `${num}/${den}`;
}

export function formatQuote(tenths: number, style: "us" | "uk"): string {
  return style === "uk" ? formatFractional(tenths) : formatAmerican(tenths);
}

export function formatMult(mult: number): string {
  if (!Number.isFinite(mult)) return "—";
  return `${mult.toFixed(2)}x`;
}

export function formatShares(micro: number): string {
  const n = micro / USDC;
  if (n >= 100) return n.toLocaleString("en-US", { maximumFractionDigits: 1 });
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}
