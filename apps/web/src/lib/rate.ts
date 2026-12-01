import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

const hits = new Map<string, { n: number; t: number }>();
const VISITOR = "bagwork_rid";

function secret() {
  const holder = globalThis as typeof globalThis & { __bagworkVisitor?: string };
  if (!holder.__bagworkVisitor) holder.__bagworkVisitor = randomBytes(32).toString("hex");
  return holder.__bagworkVisitor;
}

function seal(id: string) {
  const mac = createHmac("sha256", secret()).update(id).digest("base64url");
  return `${id}.${mac}`;
}

/** Accept only a cookie this process issued. A client-chosen value does not open a new bucket. */
export function openVisitor(token: string | undefined | null): string | null {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot < 1) return null;
  const id = token.slice(0, dot);
  const mac = token.slice(dot + 1);
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(id) || mac.length < 10) return null;
  const expected = createHmac("sha256", secret()).update(id).digest("base64url");
  const left = Buffer.from(mac);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  return id;
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  };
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

/** Issue a visitor cookie on ordinary page loads, before any expensive request. */
export async function ensureVisitor() {
  const jar = await cookies();
  if (openVisitor(jar.get(VISITOR)?.value)) return;
  jar.set(VISITOR, seal(randomBytes(18).toString("base64url")), cookieOptions());
}

/**
 * Limit one browser. A missing or forged cookie is replaced and this call is refused,
 * so discarding the cookie cannot buy a new allowance or block anyone else's.
 */
export async function limitVisitor(prefix: string, perCookie: number) {
  const jar = await cookies();
  const id = openVisitor(jar.get(VISITOR)?.value);
  if (!id) {
    jar.set(VISITOR, seal(randomBytes(18).toString("base64url")), cookieOptions());
    throw new Error("Too many requests. Wait a minute.");
  }
  limit(`${prefix}:${id}`, perCookie);
}
