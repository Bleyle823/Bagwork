import { NextResponse } from "next/server";
import { confirmCombo, picksFromBody } from "@/lib/db";
import { limit } from "@/lib/rate";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Sign in to trade." }, { status: 401 });
  try {
    limit(`combo:${session.accountId}`);
    const body = (await request.json()) as {
      legs?: unknown;
      outcomeIds?: unknown;
      stakeUsd?: unknown;
      maker?: unknown;
      signature?: unknown;
      requestId?: unknown;
    };
    const result = await confirmCombo(
      session.accountId,
      picksFromBody(body),
      Number(body.stakeUsd),
      String(body.maker ?? ""),
      String(body.signature ?? ""),
      typeof body.requestId === "string" ? body.requestId : undefined,
    );
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not confirm the combo.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
