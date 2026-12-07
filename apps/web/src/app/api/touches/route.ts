import { listTouches } from "@/lib/db";
import { openVisitor } from "@/lib/rate";

export const dynamic = "force-dynamic";

const MAX_STREAMS = 32;
const PER_VISITOR = 2;
const encoder = new TextEncoder();

type Subscriber = {
  id: string;
  send: (chunk: Uint8Array) => void;
};

const subscribers = new Set<Subscriber>();
const counts = new Map<string, number>();
let timer: ReturnType<typeof setInterval> | null = null;
let polling = false;

function visitorId(request: Request) {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(/(?:^|;)\s*bagwork_rid=([^;]+)/);
  return openVisitor(match?.[1] ? decodeURIComponent(match[1]) : null) ?? "unsigned";
}

async function broadcast() {
  if (polling || subscribers.size === 0) return;
  polling = true;
  try {
    const rows = await listTouches();
    const chunk = encoder.encode(`data: ${JSON.stringify({ touches: rows })}\n\n`);
    for (const subscriber of subscribers) {
      try {
        subscriber.send(chunk);
      } catch {
        release(subscriber.id, subscriber);
      }
    }
  } finally {
    polling = false;
  }
}

function ensureTimer() {
  if (timer) return;
  timer = setInterval(() => {
    broadcast().catch(() => undefined);
  }, 5_000);
}

function release(id: string, subscriber: Subscriber) {
  subscribers.delete(subscriber);
  const next = (counts.get(id) ?? 1) - 1;
  if (next <= 0) counts.delete(id);
  else counts.set(id, next);
  if (subscribers.size === 0 && timer) {
    clearInterval(timer);
    timer = null;
  }
}

export async function GET(request: Request) {
  const id = visitorId(request);
  const cap = id === "unsigned" ? 2 : PER_VISITOR;
  if (subscribers.size >= MAX_STREAMS || (counts.get(id) ?? 0) >= cap) {
    return new Response(JSON.stringify({ error: "Too many streams." }), {
      status: 429,
      headers: { "content-type": "application/json" },
    });
  }
  counts.set(id, (counts.get(id) ?? 0) + 1);
  let subscriber: Subscriber | null = null;
  const stream = new ReadableStream({
    start(controller) {
      subscriber = {
        id,
        send: (chunk) => controller.enqueue(chunk),
      };
      subscribers.add(subscriber);
      ensureTimer();
      broadcast().catch(() => undefined);
    },
    cancel() {
      if (subscriber) release(id, subscriber);
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    },
  });
}
