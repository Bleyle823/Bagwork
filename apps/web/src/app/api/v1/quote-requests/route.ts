import { NextResponse } from "next/server";
import { createQuoteRequest, picksFromBody } from "@/lib/db";
import { limit, limitVisitor } from "@/lib/rate";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: { code: "UNAUTHORIZED" } }, { status: 401 });
  try {
    await limitVisitor("quote", 20);
    limit(`quote:${session.accountId}`, 30);
    const body = (await request.json()) as {
      legs?: unknown;
      outcomeIds?: unknown;
      bet_amount?: unknown;
      stakeUsd?: unknown;
    };
    const bet = Number(body.bet_amount ?? body.stakeUsd);
    const created = await createQuoteRequest(session.accountId, picksFromBody(body), bet);
    return NextResponse.json({ data: { quote_request: created.request, quotes: created.quotes } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "VALIDATION_ERROR";
    return NextResponse.json({ error: { code: "VALIDATION_ERROR", message } }, { status: 400 });
  }
}
