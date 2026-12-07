import { NextResponse } from "next/server";
import { toggleFollow } from "@/lib/db";
import { limitVisitor } from "@/lib/rate";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const length = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(length) && length > 500) {
      return NextResponse.json({ error: "Request is too large." }, { status: 413 });
    }
    await limitVisitor("follow", 20);
    const session = await readSession();
    if (!session) return NextResponse.json({ error: "Sign in to follow a trader." }, { status: 401 });
    const body = (await request.json().catch(() => ({}))) as { name?: unknown };
    const following = await toggleFollow(session.accountId, String(body.name ?? ""));
    return NextResponse.json({ following });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not follow.";
    const status = message.startsWith("Too many") ? 429 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
