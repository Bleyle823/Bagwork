import { readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import bs58 from "bs58";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  SYSVAR_CLOCK_PUBKEY,
  SYSVAR_RENT_PUBKEY,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";

const root = join(import.meta.dirname, "..", "..", "..");

function loadEnv(rel: string) {
  const text = readFileSync(join(root, rel), "utf8");
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 1) continue;
    const key = line.slice(0, i);
    const value = line.slice(i + 1);
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnv(".env");
loadEnv("apps/web/.env");

function loadPayer(): Keypair {
  const raw = process.env.SOLANA_PAYER_KEY?.trim();
  if (raw) {
    const secret = raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw);
    if (secret.length !== 64) throw new Error("SOLANA_PAYER_KEY must be a 64-byte secret.");
    return Keypair.fromSecretKey(secret);
  }
  const file = join(homedir(), ".config", "solana", "id.json");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(file, "utf8"))));
}

const LOADER = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const BUFFER_METADATA = 37;
const CHUNK = 900;
const PROGRAM_ID = new PublicKey("GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv");
const RPC_URL = process.env.SOLANA_RPC_URL?.trim() || process.env.NEXT_PUBLIC_SOLANA_RPC?.trim();
if (!RPC_URL) throw new Error("SOLANA_RPC_URL is not set.");

const soPath = join(root, "target", "deploy", "bagwork_vault.so");

function u32(n: number) {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(n);
  return buf;
}

function u64(n: number) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(BigInt(n));
  return buf;
}

function ix(keys: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[], data: Buffer) {
  return new TransactionInstruction({ keys, programId: LOADER, data });
}

const elf = readFileSync(soPath);
const flags = elf.readUInt32LE(48);
if (flags !== 3) throw new Error(`vault ELF e_flags=0x${flags.toString(16)} (need 0x3)`);

const payer = loadPayer();
const connection = new Connection(RPC_URL, "confirmed");
const buffer = Keypair.generate();
const space = BUFFER_METADATA + elf.length;
const rent = await connection.getMinimumBalanceForRentExemption(space);
const [programData] = PublicKey.findProgramAddressSync([PROGRAM_ID.toBuffer()], LOADER);

console.log(
  JSON.stringify({
    payer: payer.publicKey.toBase58(),
    program: PROGRAM_ID.toBase58(),
    buffer: buffer.publicKey.toBase58(),
    programData: programData.toBase58(),
    elfBytes: elf.length,
    flags,
    writeTxs: Math.ceil(elf.length / CHUNK),
  }),
);

const createTx = new Transaction().add(
  ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 100_000 }),
  SystemProgram.createAccount({
    fromPubkey: payer.publicKey,
    newAccountPubkey: buffer.publicKey,
    lamports: rent,
    space,
    programId: LOADER,
  }),
  ix(
    [
      { pubkey: buffer.publicKey, isSigner: false, isWritable: true },
      { pubkey: payer.publicKey, isSigner: false, isWritable: false },
    ],
    u32(0),
  ),
);
const createSig = await sendAndConfirmTransaction(connection, createTx, [payer, buffer], {
  commitment: "confirmed",
  skipPreflight: false,
});
console.log(JSON.stringify({ created: createSig }));

async function writeChunk(offset: number, bytes: Buffer, attempt = 0): Promise<string> {
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 100_000 }),
    ix(
      [
        { pubkey: buffer.publicKey, isSigner: false, isWritable: true },
        { pubkey: payer.publicKey, isSigner: true, isWritable: false },
      ],
      Buffer.concat([u32(1), u32(offset), u64(bytes.length), bytes]),
    ),
  );
  try {
    return await sendAndConfirmTransaction(connection, tx, [payer], {
      commitment: "confirmed",
      skipPreflight: true,
    });
  } catch (err) {
    if (attempt >= 6) throw err;
    await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    return writeChunk(offset, bytes, attempt + 1);
  }
}

for (let offset = 0; offset < elf.length; offset += CHUNK) {
  const chunk = elf.subarray(offset, Math.min(offset + CHUNK, elf.length));
  await writeChunk(offset, chunk);
  const done = Math.min(offset + CHUNK, elf.length);
  if (done === elf.length || done % (CHUNK * 40) < CHUNK) {
    console.log(JSON.stringify({ written: done, of: elf.length }));
  }
}

const upgradeTx = new Transaction().add(
  ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
  ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 100_000 }),
  ix(
    [
      { pubkey: programData, isSigner: false, isWritable: true },
      { pubkey: PROGRAM_ID, isSigner: false, isWritable: true },
      { pubkey: buffer.publicKey, isSigner: false, isWritable: true },
      { pubkey: payer.publicKey, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: payer.publicKey, isSigner: true, isWritable: false },
    ],
    u32(3),
  ),
);
const upgradeSig = await sendAndConfirmTransaction(connection, upgradeTx, [payer], {
  commitment: "confirmed",
  skipPreflight: false,
});
const info = await connection.getAccountInfo(PROGRAM_ID, "confirmed");
console.log(
  JSON.stringify({
    upgraded: upgradeSig,
    programOwner: info?.owner.toBase58() ?? null,
    programDataLen: info?.data.length ?? 0,
    executable: info?.executable ?? false,
  }),
);
