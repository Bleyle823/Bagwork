export function explorerTx(signature: string | null | undefined) {
  if (!signature) return null;
  const cluster = process.env.NEXT_PUBLIC_SOLANA_CLUSTER ?? "devnet";
  return `https://explorer.solana.com/tx/${encodeURIComponent(signature)}?cluster=${cluster}`;
}

export function explorerAccount(address: string) {
  const cluster = process.env.NEXT_PUBLIC_SOLANA_CLUSTER ?? "devnet";
  return `https://explorer.solana.com/address/${encodeURIComponent(address)}?cluster=${cluster}`;
}
