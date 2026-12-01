import { listTouches } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream({
    async start(controller) {
      const send = async () => {
        const rows = await listTouches();
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ touches: rows })}\n\n`));
      };
      await send();
      timer = setInterval(() => {
        send().catch(() => undefined);
      }, 5_000);
    },
    cancel() {
      if (timer) clearInterval(timer);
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
