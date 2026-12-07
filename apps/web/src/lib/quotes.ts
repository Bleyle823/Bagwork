import { postJson } from "./post";

export type MakerQuoteView = {
  maker: string;
  payoutMicro: number;
  multiplier: number;
  requestId?: string;
  feeMicro?: number;
};

export async function requestQuotes(
  legs: { outcomeId: string; side: "yes" | "no" }[],
  stakeUsd: number,
  signal?: AbortSignal,
): Promise<{ quotes: MakerQuoteView[]; feeMicro: number; requestId?: string; error?: string }> {
  const response = await postJson("/api/combos/quote", { legs, stakeUsd }, signal);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? "Could not request a quote.");
  if (body.quotes?.length) return body;
  const id = body.requestId as string | undefined;
  if (!id) return body;
  const started = Date.now();
  while (Date.now() - started < 12_000) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    await new Promise((resolve) => setTimeout(resolve, 350));
    const next = await fetch(`/api/combos/quote?id=${encodeURIComponent(id)}`, { signal });
    const quoted = await next.json();
    if (quoted.quotes?.length) return { ...body, quotes: quoted.quotes, requestId: id };
  }
  return { ...body, quotes: [] };
}
