export type Cluster = "devnet" | "localnet";

export type ProgramIds = {
  markets: string;
  combo: string;
  vault: string;
  usdcMint: string;
  cluster: Cluster;
};

export const DEVNET_IDS: ProgramIds = {
  markets: process.env.NEXT_PUBLIC_MARKETS_PROGRAM ?? "FTcRz2h8ksWjWAuCZZR1tcYD57FAa62dL5QXs3MnxL9Q",
  combo: process.env.NEXT_PUBLIC_COMBO_PROGRAM ?? "2rMfsDQZWvqBM3vM1kyFN2DvKNhkQbcd5xH6BPUw1hoN",
  vault: process.env.NEXT_PUBLIC_VAULT_PROGRAM ?? "",
  usdcMint: process.env.NEXT_PUBLIC_USDC_MINT ?? "",
  cluster: "devnet",
};

export type VaultBalances = {
  grossMicro: number;
  lockedMicro: number;
  freeMicro: number;
};

export type QuoteRequest = {
  legs: { marketId: string; side: "yes" | "no"; exclusionKeys: string[] }[];
  stakeMicro: number;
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
    getJson("/api/combos/quote", { method: "POST", body: JSON.stringify(body) }),
  vault: () => getJson<VaultBalances>("/api/vault"),
};
