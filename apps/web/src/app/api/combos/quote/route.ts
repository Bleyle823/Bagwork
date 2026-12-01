import { NextResponse } from "next/server";
import { previewCombo } from "@/lib/db";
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
  return JSON.parse(text) as { outcomeIds?: unknown; stakeUsd?: unknown };
}

export async function POST(request: Request) {
  try {
    await limitVisitor("quote", 20);
    const session = await readSession();
    if (session) limit(`quote:${session.accountId}`, 30);
    const body = await readBody(request);
    const outcomeIds = Array.isArray(body.outcomeIds) ? body.outcomeIds.map(String).slice(0, 5) : [];
    const quoted = await previewCombo(outcomeIds, Number(body.stakeUsd));
    return NextResponse.json(quoted);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Bad quote";
    const status = message.startsWith("Too many") ? 429 : message.includes("too large") ? 413 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
