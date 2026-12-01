import { randomBytes } from "crypto";
import { cookies } from "next/headers";

const hits = new Map<string, { n: number; t: number }>();
const VISITOR = "bagwork_rid";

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

/** Cap a visitor by a cookie this server set. Ignore forwarded-for. */
export async function limitVisitor(prefix: string, perCookie: number, globalMax: number) {
  limit(`${prefix}:all`, globalMax);
  const jar = await cookies();
  let id = jar.get(VISITOR)?.value ?? "";
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(id)) {
    id = randomBytes(18).toString("base64url");
    jar.set(VISITOR, id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  limit(`${prefix}:${id}`, perCookie);
}
