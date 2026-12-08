import { NextResponse } from "next/server";
import { deposit } from "@/lib/db";
import { limit } from "@/lib/rate";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Sign in to trade." }, { status: 401 });
  try {
    limit(`deposit:${session.accountId}`, 20);
    const body = await request.json();
    const result = await deposit(session.accountId, Number(body.amountUsd ?? 0), { topUp: Boolean(body.topUp) });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Deposit failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
