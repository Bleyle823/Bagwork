import { readFileSync } from "fs";
import { join } from "path";
import { comboWindowOpen, exclusionOverlap, twoSided } from "@bagwork/engine";

const root = join(import.meta.dirname, "..", "..", "..");
function loadEnv(rel: string) {
  const text = readFileSync(join(root, rel), "utf8");
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 1) continue;
    const key = line.slice(0, i);
    const value = line.slice(i + 1);
    if (!process.env[key]) process.env[key] = value;
  }
}
loadEnv(".env");
loadEnv("apps/web/.env");

const { listQuestions } = await import("../src/lib/db.ts");

const base = "http://127.0.0.1:3847";
const payer = "8S7wsCxp2HPupeKRYLbgobK1gToVV8MDqFQ9LeJ9eY7t";
const cookies: string[] = [];

function cookieHeader() {
  return cookies.map((c) => c.split(";")[0]).join("; ");
}

async function req(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const cookie = cookieHeader();
  if (cookie) headers.set("cookie", cookie);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  const res = await fetch(`${base}${path}`, { ...init, headers });
  const set = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  for (const part of set) {
    const name = part.split("=")[0];
    const rest = cookies.filter((c) => !c.startsWith(`${name}=`));
    cookies.length = 0;
    cookies.push(...rest, part);
  }
  const text = await res.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text.slice(0, 400);
  }
  return { ok: res.ok, status: res.status, body };
}

function expect(cond: unknown, message: string, extra?: unknown): asserts cond {
  if (!cond) {
    throw new Error(extra ? `${message} ${JSON.stringify(extra)}` : message);
  }
}

const health = await req("/api/v1/health");
expect(health.ok && (health.body as { mode?: string }).mode === "devnet", "Health is not on devnet.", health.body);
await req("/api/session");

const questions = await listQuestions({ closing: "week" });
const eligible = questions.filter(
  (q) =>
    comboWindowOpen(q.closesAt) &&
    q.outcomes.some((o) => twoSided(o.priceTenths)),
);
expect(eligible.length >= 2, `Need two Combo-window markets, got ${eligible.length}.`);

let legs: { outcomeId: string; side: "yes" }[] | null = null;
outer: for (let i = 0; i < eligible.length; i++) {
  for (let j = i + 1; j < eligible.length; j++) {
    const left = eligible[i];
    const right = eligible[j];
    if (exclusionOverlap(left.exclusionKeys, right.exclusionKeys)) continue;
    const a = left.outcomes.find((o) => twoSided(o.priceTenths));
    const b = right.outcomes.find((o) => twoSided(o.priceTenths));
    if (!a || !b) continue;
    legs = [
      { outcomeId: a.id, side: "yes" },
      { outcomeId: b.id, side: "yes" },
    ];
    break outer;
  }
}
expect(legs, "Could not find two uncorrelated Combo legs.");

const session = await req("/api/session", {
  method: "POST",
  body: JSON.stringify({ address: payer, displayName: "e2ecycle" }),
});
expect(session.ok, "Sign-in failed.", session.body);
const opened = session.body as { session: { cashMicro: number; address: string } };
expect(opened.session.address === payer, "Session is not the payer vault.");
const synced = await req("/api/session");
const cashBefore = (synced.body as { session: { cashMicro: number } }).session.cashMicro;

const quoted = await req("/api/combos/quote", {
  method: "POST",
  body: JSON.stringify({ legs, stakeUsd: 4 }),
});
expect(quoted.ok, "Quote failed.", quoted.body);
const quoteBody = quoted.body as {
  quotes: { maker: string }[];
  requestId: string;
  feeMicro: number;
  userCostMicro: number;
};
expect(quoteBody.quotes.length > 0, "RFQ returned no quotes.", quoteBody);

const accepted = await req("/api/combos/accept", {
  method: "POST",
  body: JSON.stringify({
    legs,
    stakeUsd: 4,
    maker: quoteBody.quotes[0].maker,
    requestId: quoteBody.requestId,
  }),
});
expect(accepted.ok, "Accept failed.", accepted.body);
const placed = accepted.body as {
  needsSignature?: boolean;
  signature?: string;
  id?: string;
  cashMicro?: number;
};
expect(!placed.needsSignature, "Payer lock should not need a wallet prompt.", placed);
expect(placed.signature && placed.id, "Accept did not return a lock signature.", placed);

const afterPlace = await req("/api/session");
const cashAfterPlace = (afterPlace.body as { session: { cashMicro: number } }).session.cashMicro;
expect(
  cashAfterPlace === placed.cashMicro && cashAfterPlace < cashBefore,
  "Session cash did not drop after lock.",
  { cashBefore, cashAfterPlace, placed: placed.cashMicro },
);

const cashed = await req("/api/combos/cashout", {
  method: "POST",
  body: JSON.stringify({ id: placed.id }),
});
expect(cashed.ok, "Cash-out failed.", cashed.body);
const cashOutBody = cashed.body as { needsSignature?: boolean; signature?: string; cashMicro?: number };
expect(!cashOutBody.needsSignature, "Payer cash-out should not need a wallet prompt.", cashOutBody);
expect(cashOutBody.signature, "Cash-out missing signature.", cashOutBody);

const afterCash = await req("/api/session");
const cashAfterCash = (afterCash.body as { session: { cashMicro: number } }).session.cashMicro;
expect(cashAfterCash === cashOutBody.cashMicro, "Session cash did not match vault after cash-out.", {
  cashAfterCash,
  reported: cashOutBody.cashMicro,
});

console.log(
  JSON.stringify(
    {
      ok: true,
      health: health.body,
      cashBefore,
      cashAfterPlace,
      cashAfterCash,
      lock: placed.signature,
      cashOut: cashOutBody.signature,
      comboId: placed.id,
      maker: quoteBody.quotes[0].maker,
      lockExplorer: `https://explorer.solana.com/tx/${placed.signature}?cluster=devnet`,
      cashOutExplorer: `https://explorer.solana.com/tx/${cashOutBody.signature}?cluster=devnet`,
    },
    null,
    2,
  ),
);
