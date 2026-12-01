import { NextResponse } from "next/server";
import { previewCombo } from "@/lib/db";
import { clientKey, limit } from "@/lib/rate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    limit(`quote:${clientKey(request)}`, 30);
    const body = await request.json();
    const outcomeIds = Array.isArray(body.outcomeIds) ? body.outcomeIds.map(String).slice(0, 5) : [];
    const quote = await previewCombo(outcomeIds, Number(body.stakeUsd));
    return NextResponse.json(quote);
  } catch (error) {
    const message = error instanceof Error ? error.message : "No quote.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
