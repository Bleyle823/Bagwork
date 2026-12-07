import { NextResponse } from "next/server";
import { confirmChainTx, withdraw } from "@/lib/db";
import { limit } from "@/lib/rate";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Sign in to trade." }, { status: 401 });
  try {
    limit(`withdraw:${session.accountId}`, 20);
    const body = await request.json();
    if (body.signature) {
      const result = await confirmChainTx(session.accountId, String(body.signature));
      return NextResponse.json(result);
    }
    const result = await withdraw(session.accountId, Number(body.amountUsd));
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Withdraw failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
