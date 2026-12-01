import { NextResponse } from "next/server";
import { exclusionOverlap } from "@bagwork/engine";
import { previewCombo } from "@/lib/db";
import { limit } from "@/lib/rate";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await readSession();
  const body = (await request.json()) as {
    outcomeIds?: string[];
    stakeUsd?: number;
    exclusionKeys?: string[][];
  };
  const groups = body.exclusionKeys ?? [];
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      if (exclusionOverlap(groups[i], groups[j])) {
        return NextResponse.json({ error: "Those legs cannot share a parlay." }, { status: 400 });
      }
    }
  }
  try {
    limit(`quote:${session?.accountId ?? "anon"}`);
    const quoted = await previewCombo(body.outcomeIds ?? [], body.stakeUsd ?? 0);
    return NextResponse.json(quoted);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Bad quote";
    const status = message.startsWith("Too many") ? 429 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
