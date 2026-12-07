import { NextResponse } from "next/server";
import { featuredCards } from "@/lib/featured";

export const dynamic = "force-dynamic";

export async function GET() {
  const cards = await featuredCards();
  return NextResponse.json({ cards, updatedAt: new Date().toISOString() });
}
