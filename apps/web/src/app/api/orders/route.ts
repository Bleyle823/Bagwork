import { NextResponse } from "next/server";
import { placeOrder } from "@/lib/db";
import { limit } from "@/lib/rate";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Sign in to trade." }, { status: 401 });
  try {
    limit(`order:${session.accountId}`);
    const body = await request.json();
    const result = await placeOrder(session.accountId, {
      outcomeId: String(body.outcomeId ?? ""),
      side: body.side === "sell" ? "sell" : "buy",
      pole: body.pole === "no" ? "no" : "yes",
      mode: body.mode === "limit" ? "limit" : "market",
      amountUsd: Number(body.amountUsd),
      priceCents: body.priceCents == null ? undefined : Number(body.priceCents),
      maker: typeof body.maker === "string" ? body.maker : undefined,
      requestId: typeof body.requestId === "string" ? body.requestId : undefined,
    });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Order failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
