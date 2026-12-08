export const CLUSTER = (process.env.NEXT_PUBLIC_SOLANA_CLUSTER ?? "devnet") as "devnet" | "localnet";
export const VAULT_PROGRAM = process.env.NEXT_PUBLIC_VAULT_PROGRAM ?? "GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv";
export const RPC_URL = process.env.SOLANA_RPC_URL ?? process.env.NEXT_PUBLIC_SOLANA_RPC ?? "https://api.devnet.solana.com";

export function chainStatus() {
  const payer = Boolean(process.env.SOLANA_PAYER_KEY);
  const mint = Boolean(process.env.NEXT_PUBLIC_USDC_MINT);
  const publicRpc = RPC_URL.includes("api.devnet.solana.com");
  return {
    cluster: CLUSTER,
    program: VAULT_PROGRAM,
    rpc: RPC_URL,
    publicRpc,
    ready: payer && mint,
    mode: payer && mint ? ("devnet" as const) : ("paper" as const),
  };
}

export function looksLikeSolanaAddress(value: string) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
}