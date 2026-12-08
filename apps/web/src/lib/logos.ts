function allowedHost(hostname: string) {
  if (hostname === "polymarket.com" || hostname.endsWith(".polymarket.com")) return true;
  if (hostname === "kalshi.com" || hostname.endsWith(".kalshi.com")) return true;
  if (hostname === "polymarket-upload.s3.us-east-2.amazonaws.com") return true;
  if (hostname.endsWith(".amazonaws.com") && /polymarket|kalshi/i.test(hostname)) return true;
  return false;
}

const LOCAL: Record<string, string> = {
  "dfb-pokal": "/brand/dfb-pokal.png",
  bundesliga: "/brand/bundesliga.png",
  "ligue 1": "/brand/ligue-1.png",
  kalshi: "/brand/kalshi.png",
  polymarket: "/brand/polymarket.png",
  bitcoin: "/brand/bitcoin.svg",
};

/** League, venue, and bitcoin marks shipped with the app. */
export function localCrest(name: string | null | undefined): string | null {
  if (!name) return null;
  return LOCAL[name.trim().toLowerCase()] ?? null;
}

/** Keep local brand files, plus https logos published by Polymarket or Kalshi. */
export function safeLogo(url: unknown): string | null {
  if (typeof url !== "string" || url.length > 500) return null;
  if (/^\/brand\/[a-z0-9._-]+$/i.test(url)) return url;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (!allowedHost(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
