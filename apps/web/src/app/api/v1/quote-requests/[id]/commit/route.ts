import { NextResponse } from "next/server";
import { commitQuoteRequest } from "@/lib/db";
import { limit } from "@/lib/rate";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: { code: "UNAUTHORIZED" } }, { status: 401 });
  try {
    limit(`combo:${session.accountId}`);
    const { id } = await params;
    const body = (await request.json()) as {
      expected_version?: unknown;
      displayed_quote_id?: unknown;
      displayed_quote_book_seq?: unknown;
      min_payout_odds_seen?: unknown;
      signature?: unknown;
    };
    const result = await commitQuoteRequest(session.accountId, id, {
      expectedVersion: Number(body.expected_version ?? 1),
      quoteId: String(body.displayed_quote_id ?? ""),
      bookSeq: Number(body.displayed_quote_book_seq ?? 0),
      minOdds: Number(body.min_payout_odds_seen ?? 0),
      signature: typeof body.signature === "string" ? body.signature : undefined,
    });
    if ("needsSignature" in result && result.needsSignature) {
      return NextResponse.json({
        data: {
          status: "needs_signature",
          quote_request_id: id,
          quote_id: result.quote_id,
          transaction: result.transaction,
        },
      });
    }
    return NextResponse.json({
      data: {
        status: "committed",
        quote_request_id: id,
        rfq_id: "id" in result ? result.id : id,
        quote_id: result.quote_id,
        selected_payout_odds: result.multiplier,
        confirmation_deadline: new Date(Date.now() + 5_000).toISOString(),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "COMMIT_FAILED";
    const status = message.includes("not found") ? 404 : 409;
    return NextResponse.json({ error: { code: "COMMIT_FAILED", details: { reason: message } } }, { status });
  }
}
