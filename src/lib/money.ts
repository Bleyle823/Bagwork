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

export function formatMult(mult: number): string {
  if (!Number.isFinite(mult)) return "—";
  return `${mult.toFixed(2)}x`;
}

export function formatShares(micro: number): string {
  const n = micro / USDC;
  if (n >= 100) return n.toLocaleString("en-US", { maximumFractionDigits: 1 });
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}
