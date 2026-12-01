const HOSTS = new Set([
  "polymarket-upload.s3.us-east-2.amazonaws.com",
  "polymarket-upload.s3.amazonaws.com",
]);

/** Keep only https logos published by Polymarket for its markets and teams. */
export function safeLogo(url: unknown): string | null {
  if (typeof url !== "string" || url.length > 400) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (!HOSTS.has(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
