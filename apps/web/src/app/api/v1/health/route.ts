import { NextResponse } from "next/server";
import { chainStatus, keelKeypair, readVault } from "@/lib/chain";

export const dynamic = "force-dynamic";

let keelCache: { at: number; keel: { owner: string; free: number; gross: number; locked: number } | null } | null = null;

export async function GET() {
  const chain = chainStatus();
  let keel: { owner: string; free: number; gross: number; locked: number } | null = keelCache && Date.now() - keelCache.at < 20_000 ? keelCache.keel : null;
  if (chain.ready && !(keelCache && Date.now() - keelCache.at < 20_000)) {
    try {
      const owner = keelKeypair().publicKey.toBase58();
      const vault = await readVault(owner);
      if (vault) keel = { owner, free: vault.free, gross: vault.gross, locked: vault.locked };
    } catch {
      keel = keelCache?.keel ?? null;
    }
    keelCache = { at: Date.now(), keel };
  }
  return NextResponse.json({
    mode: chain.mode,
    cluster: chain.cluster,
    publicRpc: chain.publicRpc,
    keelOnline: Boolean(keel && keel.free > 0),
    keelFreeUsd: keel ? keel.free / 1_000_000 : 0,
    explorer: `https://explorer.solana.com/address/${chain.program}?cluster=${chain.cluster}`,
  });
}
