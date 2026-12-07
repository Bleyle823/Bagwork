import { NextResponse } from "next/server";
import { confirmCashOut } from "@/lib/db";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Sign in to trade." }, { status: 401 });
  try {
    const body = (await request.json()) as { id?: unknown; signature?: unknown };
    const result = await confirmCashOut(session.accountId, String(body.id ?? ""), String(body.signature ?? ""));
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not confirm the cash-out.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
