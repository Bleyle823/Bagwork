import { NextResponse } from "next/server";
import { ensureVisitor, limitVisitor } from "@/lib/rate";
import { closeSession, openSession, readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  await ensureVisitor();
  const session = await readSession();
  return NextResponse.json({ session });
}

export async function POST(request: Request) {
  try {
    const length = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(length) && length > 2_000) {
      return NextResponse.json({ error: "Request is too large." }, { status: 413 });
    }
    await limitVisitor("open-session", 4);
    const body = await request.json().catch(() => ({}));
    const session = await openSession(String(body.displayName ?? "").slice(0, 20));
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
