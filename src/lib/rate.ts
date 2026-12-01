const hits = new Map<string, { n: number; t: number }>();

/** One caller cannot fill a bucket that other visitors share. */
export function clientKey(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0] ?? "";
  const raw = forwarded || request.headers.get("x-real-ip") || "anonymous";
  const cleaned = raw.trim().slice(0, 64).replace(/[^a-zA-Z0-9:.]/g, "");
  return cleaned || "anonymous";
}

export function limit(key: string, max = 40) {
  const now = Date.now();
  if (hits.size > 4_000) {
    for (const [entry, row] of hits) {
      if (now - row.t > 60_000) hits.delete(entry);
    }
    if (hits.size > 4_000) {
      const oldest = [...hits.entries()].sort((a, b) => a[1].t - b[1].t).slice(0, 1_000);
      for (const [entry] of oldest) hits.delete(entry);
    }
  }
  const row = hits.get(key);
  if (!row || now - row.t > 60_000) {
    hits.set(key, { n: 1, t: now });
    return;
  }
  row.n += 1;
  if (row.n > max) throw new Error("Too many requests. Wait a minute.");
}
