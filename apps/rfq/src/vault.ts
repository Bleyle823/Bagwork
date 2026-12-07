import { createHash, randomUUID } from "node:crypto";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import bs58 from "bs58";

const VAULT_PROGRAM = process.env.NEXT_PUBLIC_VAULT_PROGRAM ?? "GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv";
const RPC_URL = process.env.SOLANA_RPC_URL ?? process.env.NEXT_PUBLIC_SOLANA_RPC ?? "https://api.devnet.solana.com";
const KEEL_SEED = "bagwork-keel";

function disc(name: string) {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}

function u64le(value: number) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(BigInt(Math.trunc(value)));
  return buf;
}

export function loadPayer(): Keypair {
  const raw = process.env.SOLANA_PAYER_KEY?.trim();
  if (!raw) throw new Error("SOLANA_PAYER_KEY is not set.");
  const secret = raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw) as number[]) : bs58.decode(raw);
  if (secret.length !== 64) throw new Error("SOLANA_PAYER_KEY must be a 64-byte secret.");
  return Keypair.fromSecretKey(secret);
}

export function keelKeypair(payer = loadPayer()) {
  const raw = process.env.KEEL_MAKER_KEY?.trim();
  if (raw) {
    const secret = raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw) as number[]) : bs58.decode(raw);
    if (secret.length !== 64) throw new Error("KEEL_MAKER_KEY must be a 64-byte secret.");
    return Keypair.fromSecretKey(secret);
  }
  return Keypair.fromSeed(createHash("sha256").update(Buffer.from(payer.secretKey)).update(KEEL_SEED).digest().subarray(0, 32));
}

function vaultProgram() {
  return new PublicKey(VAULT_PROGRAM);
}

export function vaultPda(owner: PublicKey) {
  return PublicKey.findProgramAddressSync([Buffer.from("vault"), owner.toBuffer()], vaultProgram())[0];
}

function tokenPda(owner: PublicKey) {
  return PublicKey.findProgramAddressSync([Buffer.from("tokens"), owner.toBuffer()], vaultProgram())[0];
}

function faucetPda() {
  return PublicKey.findProgramAddressSync([Buffer.from("faucet")], vaultProgram())[0];
}

function mintPubkey() {
  const mint = process.env.NEXT_PUBLIC_USDC_MINT?.trim();
  if (!mint) throw new Error("NEXT_PUBLIC_USDC_MINT is not set.");
  return new PublicKey(mint);
}

function connection() {
  return new Connection(RPC_URL, "confirmed");
}

export async function readVault(owner: PublicKey) {
  const info = await connection().getAccountInfo(vaultPda(owner), "confirmed");
  if (!info) return null;
  const data = Buffer.from(info.data);
  let offset = 8 + 32 + 1;
  const gross = Number(data.readBigUInt64LE(offset));
  offset += 8;
  const locked = Number(data.readBigUInt64LE(offset));
  return { gross, locked, free: Math.max(0, gross - locked) };
}

export async function ensureKeelFunded(amountMicro = 1_000_000_000) {
  const payer = loadPayer();
  const keel = keelKeypair(payer);
  const conn = connection();
  const mint = mintPubkey();
  const vault = vaultPda(keel.publicKey);
  const ixs: TransactionInstruction[] = [];
  if (!(await conn.getAccountInfo(keel.publicKey, "confirmed")) || (await conn.getBalance(keel.publicKey, "confirmed")) < 20_000_000) {
    ixs.push(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: keel.publicKey, lamports: 50_000_000 }));
  }
  if (!(await conn.getAccountInfo(vault, "confirmed"))) {
    ixs.push(
      new TransactionInstruction({
        programId: vaultProgram(),
        keys: [
          { pubkey: keel.publicKey, isSigner: true, isWritable: true },
          { pubkey: mint, isSigner: false, isWritable: false },
          { pubkey: vault, isSigner: false, isWritable: true },
          { pubkey: tokenPda(keel.publicKey), isSigner: false, isWritable: true },
          { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        ],
        data: Buffer.from(disc("open_vault")),
      }),
    );
  }
  const balances = await readVault(keel.publicKey);
  if (!balances || balances.free < amountMicro / 2) {
    ixs.push(
      new TransactionInstruction({
        programId: vaultProgram(),
        keys: [
          { pubkey: keel.publicKey, isSigner: true, isWritable: false },
          { pubkey: faucetPda(), isSigner: false, isWritable: false },
          { pubkey: mint, isSigner: false, isWritable: true },
          { pubkey: vault, isSigner: false, isWritable: true },
          { pubkey: tokenPda(keel.publicKey), isSigner: false, isWritable: true },
          { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        ],
        data: Buffer.concat([Buffer.from(disc("faucet")), u64le(amountMicro)]),
      }),
    );
  }
  if (ixs.length) {
    const extra = keel.publicKey.equals(payer.publicKey) ? [] : [keel];
    await sendAndConfirmTransaction(conn, new Transaction().add(...ixs), [payer, ...extra], { commitment: "confirmed" });
  }
  return { owner: keel.publicKey.toBase58(), vault: vault.toBase58(), balances: await readVault(keel.publicKey) };
}

export { randomUUID };
