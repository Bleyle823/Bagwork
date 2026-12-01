import { NextResponse } from "next/server";
import { previewCombo } from "@/lib/db";
import { limit, limitVisitor } from "@/lib/rate";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await readSession();
    if (session) limit(`quote:${session.accountId}`, 30);
    else await limitVisitor("quote", 20, 80);
    const body = await request.json();
    const outcomeIds = Array.isArray(body.outcomeIds) ? body.outcomeIds.map(String).slice(0, 5) : [];
    const quote = await previewCombo(outcomeIds, Number(body.stakeUsd));
    return NextResponse.json(quote);
  } catch (error) {
    const message = error instanceof Error ? error.message : "No quote.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
