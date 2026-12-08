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

export const BARCELONA_CREST = "/brand/fc-barcelona.png";

/** League, venue, and bitcoin marks shipped with the app. */
export function localCrest(name: string | null | undefined): string | null {
  if (!name) return null;
  return LOCAL[name.trim().toLowerCase()] ?? null;
}

/** Club crest shipped with the app. Wins over the venue logo for this name. */
export function teamCrest(name: string | null | undefined): string | null {
  if (!name) return null;
  const folded = name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(fc|cf|sc|afc|fk|ac|ud|cd)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ wins$/, "");
  if (folded === "barcelona" || folded === "barca" || folded.includes("barcelona")) return BARCELONA_CREST;
  return null;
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
