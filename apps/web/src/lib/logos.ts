function allowedHost(hostname: string) {
  if (hostname === "polymarket.com" || hostname.endsWith(".polymarket.com")) return true;
  if (hostname === "kalshi.com" || hostname.endsWith(".kalshi.com")) return true;
  if (hostname.endsWith(".amazonaws.com") && /polymarket|kalshi/i.test(hostname)) return true;
  return false;
}

/** Keep only https logos published by Polymarket or Kalshi for markets and teams. */
export function safeLogo(url: unknown): string | null {
  if (typeof url !== "string" || url.length > 500) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (!allowedHost(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
