import { NextResponse } from "next/server";
import { cancelOrder } from "@/lib/db";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Sign in to trade." }, { status: 401 });
  try {
    const body = await request.json();
    await cancelOrder(session.accountId, String(body.id ?? ""));
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not cancel.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
