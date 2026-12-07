import { createHash } from "node:crypto";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import bs58 from "bs58";

const VAULT_PROGRAM = process.env.NEXT_PUBLIC_VAULT_PROGRAM ?? "GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv";
const RPC_URL = process.env.SOLANA_RPC_URL ?? process.env.NEXT_PUBLIC_SOLANA_RPC ?? "https://api.devnet.solana.com";
const KEEL_SEED = "bagwork-keel";
const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

function disc(name: string) {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}

function u64le(value: number) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(BigInt(Math.trunc(value)));
  return buf;
}

function loadPayer(): Keypair | null {
  const raw = process.env.SOLANA_PAYER_KEY?.trim();
  if (!raw) return null;
  try {
    const secret = raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw) as number[]) : bs58.decode(raw);
    if (secret.length !== 64) return null;
    return Keypair.fromSecretKey(secret);
  } catch {
    return null;
  }
}

function tryPubkey(value: string) {
  try {
    return new PublicKey(value);
  } catch {
    return null;
  }
}

function vaultPda(owner: PublicKey, program = new PublicKey(VAULT_PROGRAM)) {
  return PublicKey.findProgramAddressSync([Buffer.from("vault"), owner.toBuffer()], program)[0];
}

function tokenPda(owner: PublicKey, program = new PublicKey(VAULT_PROGRAM)) {
  return PublicKey.findProgramAddressSync([Buffer.from("tokens"), owner.toBuffer()], program)[0];
}

function derived(payer: Keypair, label: string) {
  return Keypair.fromSeed(createHash("sha256").update(Buffer.from(payer.secretKey)).update(label).digest().subarray(0, 32));
}

function keelKeypair(payer: Keypair) {
  const raw = process.env.KEEL_MAKER_KEY?.trim();
  if (raw) {
    const secret = raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw) as number[]) : bs58.decode(raw);
    if (secret.length === 64) return Keypair.fromSecretKey(secret);
  }
  return derived(payer, KEEL_SEED);
}

export async function readVaultFree(address: string) {
  const owner = tryPubkey(address);
  if (!owner) return null;
  const info = await new Connection(RPC_URL, "confirmed").getAccountInfo(vaultPda(owner), "confirmed");
  if (!info) return null;
  const data = Buffer.from(info.data);
  const gross = Number(data.readBigUInt64LE(8 + 32 + 1));
  const locked = Number(data.readBigUInt64LE(8 + 32 + 1 + 8));
  return Math.max(0, gross - locked);
}

export async function settleComboOnChain(
  kind: 0 | 1 | 2,
  stakeMicro: number,
  payoutMicro: number,
  takerAddress: string,
  makerAddress?: string,
) {
  const payer = loadPayer();
  const takerKey = tryPubkey(takerAddress);
  if (!payer || !takerKey || !process.env.NEXT_PUBLIC_USDC_MINT) {
    throw new Error("Devnet is not configured. Set SOLANA_PAYER_KEY and NEXT_PUBLIC_USDC_MINT.");
  }
  const keel = keelKeypair(payer);
  const fee = derived(payer, "bagwork-fee");
  const makerOwner = tryPubkey(makerAddress ?? "") ?? keel.publicKey;
  const program = new PublicKey(VAULT_PROGRAM);
  const ix = new TransactionInstruction({
    programId: program,
    keys: [
      { pubkey: payer.publicKey, isSigner: true, isWritable: false },
      { pubkey: vaultPda(takerKey, program), isSigner: false, isWritable: true },
      { pubkey: vaultPda(makerOwner, program), isSigner: false, isWritable: true },
      { pubkey: vaultPda(fee.publicKey, program), isSigner: false, isWritable: true },
      { pubkey: tokenPda(takerKey, program), isSigner: false, isWritable: true },
      { pubkey: tokenPda(makerOwner, program), isSigner: false, isWritable: true },
      { pubkey: tokenPda(fee.publicKey, program), isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([Buffer.from(disc("settle")), Buffer.from([kind]), u64le(stakeMicro), u64le(payoutMicro)]),
  });
  return sendAndConfirmTransaction(new Connection(RPC_URL, "confirmed"), new Transaction().add(ix), [payer], {
    commitment: "confirmed",
  });
}
