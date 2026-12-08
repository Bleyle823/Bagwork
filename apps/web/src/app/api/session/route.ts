import { NextResponse } from "next/server";
import { syncAccountVault } from "@/lib/db";
import { ensureVisitor, limitVisitor } from "@/lib/rate";
import { closeSession, openSession, readSession, type SessionIdentityInput } from "@/lib/session";

export const dynamic = "force-dynamic";

function looksLikeSolana(address: string) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address);
}

export async function GET() {
  await ensureVisitor();
  const session = await readSession();
  if (session) {
    const vault = await syncAccountVault(session.accountId).catch(() => null);
    if (vault) return NextResponse.json({ session: { ...session, cashMicro: vault.free } });
  }
  return NextResponse.json({ session });
}

export async function POST(request: Request) {
  try {
    const length = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(length) && length > 4_000) {
      return NextResponse.json({ error: "Request is too large." }, { status: 413 });
    }
    await limitVisitor("open-session", 12);
    const body = await request.json().catch(() => ({}));
    const address = typeof body.address === "string" && looksLikeSolana(body.address) ? body.address : undefined;
    if (!address && process.env.NEXT_PUBLIC_USDC_MINT && process.env.SOLANA_PAYER_KEY) {
      return NextResponse.json({ error: "Sign in with a Solana wallet." }, { status: 400 });
    }
    const displayName = String(body.displayName ?? "trader")
      .replace(/[^A-Za-z0-9 _.']/g, "")
      .slice(0, 20)
      .padEnd(3, "x");
    const identities: SessionIdentityInput[] = [];
    if (Array.isArray(body.identities)) {
      for (const row of body.identities) {
        if (!row || typeof row !== "object") continue;
        const provider = row.provider;
        const subject = typeof row.subject === "string" ? row.subject.trim().slice(0, 200) : "";
        if ((provider !== "wallet" && provider !== "google" && provider !== "email") || !subject) continue;
        const email = typeof row.email === "string" ? row.email.trim().slice(0, 200) : null;
        identities.push({ provider, subject, email });
      }
    }
    if (address && !identities.some((item) => item.provider === "wallet" && item.subject === address)) {
      identities.unshift({ provider: "wallet", subject: address });
    }
    const session = await openSession(displayName, { address, identities });
    return NextResponse.json({ session });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not sign in.";
    const status = message.startsWith("Too many") ? 429 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE() {
  await closeSession();
  return NextResponse.json({ ok: true });
}
