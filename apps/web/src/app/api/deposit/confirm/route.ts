import { NextResponse } from "next/server";
import { confirmChainTx } from "@/lib/db";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Sign in to trade." }, { status: 401 });
  try {
    const body = await request.json();
    const result = await confirmChainTx(session.accountId, String(body.signature ?? ""));
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not confirm the deposit.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
