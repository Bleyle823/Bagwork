import { NextResponse } from "next/server";
import { previewCombo } from "@/lib/db";
import { limit, limitVisitor } from "@/lib/rate";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const length = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(length) && length > 8_000) {
      return NextResponse.json({ error: "Quote is too large." }, { status: 413 });
    }
    const session = await readSession();
    if (session) limit(`quote:${session.accountId}`, 30);
    else await limitVisitor("quote", 20);
    const body = (await request.json().catch(() => ({}))) as { outcomeIds?: unknown; stakeUsd?: unknown };
    const outcomeIds = Array.isArray(body.outcomeIds) ? body.outcomeIds.map(String).slice(0, 5) : [];
    const quoted = await previewCombo(outcomeIds, Number(body.stakeUsd));
    return NextResponse.json(quoted);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Bad quote";
    const status = message.startsWith("Too many") ? 429 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
