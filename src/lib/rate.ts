const hits = new Map<string, { n: number; t: number }>();

export function limit(key: string, max = 40) {
  const now = Date.now();
  const row = hits.get(key);
  if (!row || now - row.t > 60_000) {
    hits.set(key, { n: 1, t: now });
    return;
  }
  row.n += 1;
  if (row.n > max) throw new Error("Too many requests. Wait a minute.");
}
