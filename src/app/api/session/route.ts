import { NextResponse } from "next/server";
import { clientKey, limit } from "@/lib/rate";
import { closeSession, openSession, readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await readSession();
  return NextResponse.json({ session });
}

export async function POST(request: Request) {
  try {
    limit(`open-session:${clientKey(request)}`, 8);
    const body = await request.json().catch(() => ({}));
    const session = await openSession(String(body.displayName ?? ""));
    return NextResponse.json({ session });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not sign in.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE() {
  await closeSession();
  return NextResponse.json({ ok: true });
}
