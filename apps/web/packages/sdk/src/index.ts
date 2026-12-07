export type Cluster = "devnet" | "localnet";

export type ProgramIds = {
  markets: string;
  combo: string;
  vault: string;
  usdcMint: string;
  cluster: Cluster;
};

export const DEVNET_IDS: ProgramIds = {
  markets: process.env.NEXT_PUBLIC_MARKETS_PROGRAM ?? "GHdTxQepFjVLxztDxJtaVAmaygtmafZ9KzrJ5RfDk6A7",
  combo: process.env.NEXT_PUBLIC_COMBO_PROGRAM ?? "6w31dMzEYoqeMFSbFdBrfHbNArwUZPCYQjKLaPAfdhJa",
  vault: process.env.NEXT_PUBLIC_VAULT_PROGRAM ?? "GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv",
  usdcMint: process.env.NEXT_PUBLIC_USDC_MINT ?? "",
  cluster: "devnet",
};

export type VaultBalances = {
  grossMicro: number;
  lockedMicro: number;
  freeMicro: number;
};

export type QuoteRequest = {
  legs: { market_ticker: string; side: "yes" | "no"; venue?: "polymarket" | "kalshi" }[];
  bet_amount: number;
};

export type BookTouch = {
  questionId: string;
  outcomeId: string;
  bidTenths: number;
  askTenths: number;
};

async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { accept: "application/json", ...(init?.headers ?? {}) },
  });
  if (!response.ok) throw new Error(`${response.status} ${path}`);
  return (await response.json()) as T;
}

export const bagwork = {
  programs: () => DEVNET_IDS,
  touches: () => getJson<{ touches: BookTouch[] }>("/api/touches"),
  quote: (body: QuoteRequest) =>
    getJson("/api/v1/quote-requests", { method: "POST", body: JSON.stringify(body) }),
  commit: (id: string, body: { expected_version: number; displayed_quote_id: string; displayed_quote_book_seq: number; min_payout_odds_seen: number }) =>
    getJson(`/api/v1/quote-requests/${id}/commit`, { method: "POST", body: JSON.stringify(body) }),
  vault: () => getJson<VaultBalances>("/api/vault"),
};
