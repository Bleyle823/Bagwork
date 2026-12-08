import { NextResponse } from "next/server";
import { createQuoteRequest, fillKeelQuote, listMakerQuotes, picksFromBody, waitForMakerQuotes } from "@/lib/db";
import { limit, limitVisitor } from "@/lib/rate";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

async function readBody(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(length) && length > 8_000) throw new Error("Quote is too large.");
  const reader = request.body?.getReader();
  if (!reader) return {};
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 8_000) {
      await reader.cancel();
      throw new Error("Quote is too large.");
    }
    chunks.push(value);
  }
  if (size === 0) return {};
  const text = new TextDecoder().decode(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))));
  return JSON.parse(text) as { legs?: unknown; outcomeIds?: unknown; stakeUsd?: unknown };
}

export async function POST(request: Request) {
  try {
    await limitVisitor("quote", 20);
    const session = await readSession();
    if (session) limit(`quote:${session.accountId}`, 30);
    const body = await readBody(request);
    if (!session) return NextResponse.json({ error: "Sign in to request a quote." }, { status: 401 });
    const opened = await createQuoteRequest(session.accountId, picksFromBody(body), Number(body.stakeUsd));
    let quotes = await waitForMakerQuotes(opened.request.id, 1_000);
    if (quotes.length === 0) quotes = await fillKeelQuote(opened.request.id);
    const best = quotes[0];
    if (best) {
      try {
        const { chainStatus, prepareHouse } = await import("@/lib/chain");
        if (chainStatus().ready) {
          const collateral = Math.max(0, Number(best.payoutMicro) - opened.userCostMicro);
          await Promise.race([
            prepareHouse(collateral, session.address),
            new Promise((resolve) => setTimeout(resolve, 2_500)),
          ]);
        }
      } catch {
        // The quote is already stored. The lock funds the house when you place it.
      }
    }
    return NextResponse.json({
      quotes,
      feeMicro: opened.feeMicro,
      userCostMicro: opened.userCostMicro,
      requestId: opened.request.id,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Bad quote";
    const status = message.startsWith("Too many") ? 429 : message.includes("too large") ? 413 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function GET(request: Request) {
  try {
    const session = await readSession();
    if (!session) return NextResponse.json({ error: "Sign in to request a quote." }, { status: 401 });
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return NextResponse.json({ error: "Missing quote id." }, { status: 400 });
    const quotes = await listMakerQuotes(id);
    return NextResponse.json({ quotes, requestId: id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Bad quote";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
