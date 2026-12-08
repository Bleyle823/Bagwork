import { createHash } from "crypto";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  AuthorityType,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountInstruction,
  createMint,
  getAssociatedTokenAddressSync,
  setAuthority,
} from "@solana/spl-token";
import bs58 from "bs58";

export const CLUSTER = (process.env.NEXT_PUBLIC_SOLANA_CLUSTER ?? "devnet") as "devnet" | "localnet";
export const VAULT_PROGRAM = process.env.NEXT_PUBLIC_VAULT_PROGRAM ?? "GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv";
export const MARKETS_PROGRAM = process.env.NEXT_PUBLIC_MARKETS_PROGRAM ?? "GHdTxQepFjVLxztDxJtaVAmaygtmafZ9KzrJ5RfDk6A7";
export const COMBO_PROGRAM = process.env.NEXT_PUBLIC_COMBO_PROGRAM ?? "6w31dMzEYoqeMFSbFdBrfHbNArwUZPCYQjKLaPAfdhJa";
const PUBLIC_DEVNET = "https://api.devnet.solana.com";

export const RPC_URL = process.env.SOLANA_RPC_URL ?? process.env.NEXT_PUBLIC_SOLANA_RPC ?? PUBLIC_DEVNET;
export const KEEL_SEED = "bagwork-keel";

import { chainStatus } from "./chain-status";
export { chainStatus };

function disc(name: string) {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}

const IX = {
  openVault: disc("open_vault"),
  faucet: disc("faucet"),
  withdraw: disc("withdraw"),
  lockParlay: disc("lock_parlay"),
  cashOut: disc("cash_out"),
  settle: disc("settle"),
};

function u64le(value: number) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(BigInt(Math.trunc(value)));
  return buf;
}

function vaultProgram() {
  return new PublicKey(VAULT_PROGRAM);
}

function mintPubkey() {
  const mint = process.env.NEXT_PUBLIC_USDC_MINT?.trim();
  if (!mint) throw new Error("NEXT_PUBLIC_USDC_MINT is not set.");
  return new PublicKey(mint);
}

export function loadPayer(): Keypair {
  const raw = process.env.SOLANA_PAYER_KEY?.trim();
  if (!raw) throw new Error("SOLANA_PAYER_KEY is not set.");
  const secret = raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw);
  if (secret.length !== 64) throw new Error("SOLANA_PAYER_KEY must be a 64-byte secret.");
  return Keypair.fromSecretKey(secret);
}

export function houseKeypair(payer = loadPayer()) {
  return Keypair.fromSeed(createHash("sha256").update(Buffer.from(payer.secretKey)).update("bagwork-house").digest().subarray(0, 32));
}

export function feeKeypair(payer = loadPayer()) {
  return Keypair.fromSeed(createHash("sha256").update(Buffer.from(payer.secretKey)).update("bagwork-fee").digest().subarray(0, 32));
}

/** Keel’s own keypair. Prefer KEEL_MAKER_KEY; otherwise a seed distinct from the house. */
export function keelKeypair(payer = loadPayer()) {
  const raw = process.env.KEEL_MAKER_KEY?.trim();
  if (raw) {
    const secret = raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw);
    if (secret.length !== 64) throw new Error("KEEL_MAKER_KEY must be a 64-byte secret.");
    return Keypair.fromSecretKey(secret);
  }
  return Keypair.fromSeed(createHash("sha256").update(Buffer.from(payer.secretKey)).update(KEEL_SEED).digest().subarray(0, 32));
}

let primaryConnection: Connection | null = null;
let fallbackConnection: Connection | null = null;

export function connection() {
  primaryConnection ??= new Connection(RPC_URL, "confirmed");
  return primaryConnection;
}

function publicDevnetConnection() {
  if (RPC_URL === PUBLIC_DEVNET) return connection();
  fallbackConnection ??= new Connection(PUBLIC_DEVNET, "confirmed");
  return fallbackConnection;
}

export function vaultPda(owner: PublicKey, program = vaultProgram()) {
  return PublicKey.findProgramAddressSync([Buffer.from("vault"), owner.toBuffer()], program);
}

export function tokenPda(owner: PublicKey, program = vaultProgram()) {
  return PublicKey.findProgramAddressSync([Buffer.from("tokens"), owner.toBuffer()], program);
}

export function faucetPda(program = vaultProgram()) {
  return PublicKey.findProgramAddressSync([Buffer.from("faucet")], program);
}

function retryableRpc(error: unknown) {
  const text = error instanceof Error ? `${error.message} ${error.cause instanceof Error ? error.cause.message : ""}` : String(error);
  return /429|Too Many|failed to fetch|fetch failed|failed to get info about account|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|timed out|socket/i.test(text);
}

async function rpcRetry<T>(run: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      return await run();
    } catch (error) {
      last = error;
      if (!retryableRpc(error) || attempt === 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** attempt));
    }
  }
  throw last instanceof Error ? last : new Error("RPC failed.");
}

async function readAccount(pubkey: PublicKey) {
  try {
    return await rpcRetry(() => connection().getAccountInfo(pubkey, "confirmed"));
  } catch (error) {
    if (RPC_URL === PUBLIC_DEVNET || !retryableRpc(error)) throw error;
    return publicDevnetConnection().getAccountInfo(pubkey, "confirmed");
  }
}

async function readAccounts(pubkeys: PublicKey[]) {
  try {
    return await rpcRetry(() => connection().getMultipleAccountsInfo(pubkeys, "confirmed"));
  } catch (error) {
    if (RPC_URL === PUBLIC_DEVNET || !retryableRpc(error)) throw error;
    return publicDevnetConnection().getMultipleAccountsInfo(pubkeys, "confirmed");
  }
}

/** "confirmed" on the primary RPC, or any status on the public devnet fallback. */
async function signatureLanded(signature: string) {
  const endpoints = RPC_URL === PUBLIC_DEVNET ? [connection()] : [publicDevnetConnection(), connection()];
  for (const conn of endpoints) {
    try {
      const status = await conn.getSignatureStatuses([signature]);
      const value = status.value[0];
      if (!value) continue;
      if (value.err) throw new Error("House transaction failed on devnet.");
      if (value.confirmationStatus) return true;
    } catch (error) {
      if (error instanceof Error && error.message === "House transaction failed on devnet.") throw error;
    }
  }
  return false;
}

async function latestBlockhash() {
  if (RPC_URL === PUBLIC_DEVNET) return connection().getLatestBlockhash("confirmed");
  try {
    return await Promise.race([
      connection().getLatestBlockhash("confirmed"),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("blockhash timeout")), 2_500)),
    ]);
  } catch {
    return publicDevnetConnection().getLatestBlockhash("confirmed");
  }
}

async function submitRaw(raw: Buffer) {
  try {
    return await connection().sendRawTransaction(raw, { skipPreflight: false, maxRetries: 5 });
  } catch (error) {
    if (RPC_URL === PUBLIC_DEVNET || !retryableRpc(error)) throw error;
    return publicDevnetConnection().sendRawTransaction(raw, { skipPreflight: false, maxRetries: 5 });
  }
}

/** Operator-signed house transactions. Confirm on public devnet too: the primary RPC often misses a landed signature and then reports the blockhash as expired. */
async function send(payer: Keypair, extraSigners: Keypair[], ixs: TransactionInstruction[]) {
  let last: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const latest = await latestBlockhash();
      const tx = new Transaction().add(...ixs);
      tx.feePayer = payer.publicKey;
      tx.recentBlockhash = latest.blockhash;
      tx.sign(payer, ...extraSigners);
      const signature = await submitRaw(tx.serialize());
      const started = Date.now();
      while (Date.now() - started < 12_000) {
        if (await signatureLanded(signature)) return signature;
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
      if (await signatureLanded(signature)) return signature;
      last = new Error("Devnet did not confirm the house transaction. Try again.");
    } catch (error) {
      last = error;
      if (error instanceof Error && error.message === "House transaction failed on devnet.") throw error;
      if (!retryableRpc(error)) break;
    }
  }
  const message = last instanceof Error ? last.message : "";
  if (/block height exceeded|has expired/.test(message)) {
    throw new Error("Devnet did not confirm the house transaction. Try again.");
  }
  throw last instanceof Error ? last : new Error("Devnet did not confirm the house transaction. Try again.");
}

function openVaultIx(owner: PublicKey, mint: PublicKey) {
  const program = vaultProgram();
  const [vault] = vaultPda(owner, program);
  const [token] = tokenPda(owner, program);
  return new TransactionInstruction({
    programId: program,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: vault, isSigner: false, isWritable: true },
      { pubkey: token, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(IX.openVault),
  });
}

function faucetIx(owner: PublicKey, mint: PublicKey, amount: number) {
  const program = vaultProgram();
  const [authority] = faucetPda(program);
  const [vault] = vaultPda(owner, program);
  const [token] = tokenPda(owner, program);
  return new TransactionInstruction({
    programId: program,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: false },
      { pubkey: authority, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: true },
      { pubkey: vault, isSigner: false, isWritable: true },
      { pubkey: token, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([Buffer.from(IX.faucet), u64le(amount)]),
  });
}

async function accountExists(pubkey: PublicKey) {
  return Boolean(await readAccount(pubkey));
}

const solFundedAt = new Map<string, number>();

async function fundIfNeeded(payer: Keypair, dest: PublicKey, lamports = 50_000_000) {
  const key = dest.toBase58();
  if (Date.now() - (solFundedAt.get(key) ?? 0) < 10 * 60_000) return;
  const info = await readAccount(dest);
  if (info && info.lamports >= 10_000) {
    solFundedAt.set(key, Date.now());
    return;
  }
  await send(payer, [], [SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: dest, lamports })]);
  solFundedAt.set(key, Date.now());
}

export async function ensureVault(owner: Keypair, mint = mintPubkey()) {
  const [vault] = vaultPda(owner.publicKey);
  if (await accountExists(vault)) return;
  const payer = loadPayer();
  if (!owner.publicKey.equals(payer.publicKey)) await fundIfNeeded(payer, owner.publicKey);
  await send(payer, owner.publicKey.equals(payer.publicKey) ? [] : [owner], [openVaultIx(owner.publicKey, mint)]);
}

export function tryPubkey(value: string) {
  try {
    return new PublicKey(value);
  } catch {
    return null;
  }
}

async function serializeForOwner(owner: PublicKey, ixs: TransactionInstruction[], feePayer: PublicKey) {
  const conn = connection();
  const tx = new Transaction();
  tx.feePayer = feePayer;
  tx.recentBlockhash = (await rpcRetry(() => conn.getLatestBlockhash("confirmed"))).blockhash;
  tx.add(...ixs);
  if (feePayer.equals(loadPayer().publicKey) && !owner.equals(feePayer)) {
    tx.partialSign(loadPayer());
  }
  return tx.serialize({ requireAllSignatures: false }).toString("base64");
}

export const FAUCET_CAP_MICRO = 1_000_000_000;
export const FAUCET_LIFETIME_MICRO = FAUCET_CAP_MICRO * 10;
const TOP_UP_FLOOR_MICRO = 100_000_000;
const TOP_UP_TARGET_MICRO = 1_000_000_000;

export type VaultBalances = {
  owner: string;
  gross: number;
  locked: number;
  free: number;
  tokenAccount: string;
  faucetTaken: number;
};

export function faucetTopUpMicro(vault: { free: number; faucetTaken: number } | null) {
  const free = vault?.free ?? 0;
  const taken = vault?.faucetTaken ?? 0;
  if (free >= TOP_UP_FLOOR_MICRO) return 0;
  const room = Math.max(0, FAUCET_LIFETIME_MICRO - taken);
  const want = Math.max(0, TOP_UP_TARGET_MICRO - free);
  return Math.min(FAUCET_CAP_MICRO, room, want);
}

export async function faucetOnChain(amountMicro: number, owner = loadPayer()) {
  if (!chainStatus().ready) return null;
  await ensureVault(owner);
  return send(loadPayer(), owner.publicKey.equals(loadPayer().publicKey) ? [] : [owner], [
    faucetIx(owner.publicKey, mintPubkey(), amountMicro),
  ]);
}

const houseCache = { keelAt: 0, keelFree: 0, feeAt: 0 };

function rememberKeel(vault: { free: number } | null) {
  houseCache.keelAt = Date.now();
  houseCache.keelFree = vault?.free ?? 0;
}

async function ensureFeeVault(feeKp: Keypair) {
  if (Date.now() - houseCache.feeAt < 30_000) return;
  await ensureVault(feeKp);
  houseCache.feeAt = Date.now();
}

/** Mint to Keel at most once when free balance does not cover collateral. */
export async function ensureKeelCollateral(collateralMicro: number) {
  if (!chainStatus().ready || collateralMicro <= 0) return;
  if (Date.now() - houseCache.keelAt < 30_000 && houseCache.keelFree >= collateralMicro) return;
  const keel = keelKeypair();
  await ensureVault(keel);
  const owner = keel.publicKey.toBase58();
  let vault = await readVault(owner);
  if ((vault?.free ?? 0) >= collateralMicro) {
    rememberKeel(vault);
    return;
  }
  const room = Math.max(0, FAUCET_LIFETIME_MICRO - (vault?.faucetTaken ?? 0));
  const mintAmount = Math.min(FAUCET_CAP_MICRO, room, Math.max(0, collateralMicro - (vault?.free ?? 0)));
  if (mintAmount < 1) throw new Error("Quotes are unavailable right now. Try again in a moment.");
  await faucetOnChain(mintAmount, keel);
  vault = await readVault(owner);
  rememberKeel(vault);
  if (!vault || vault.free < collateralMicro) throw new Error("Quotes are unavailable right now. Try again in a moment.");
}

/** Fund the house and the bettor's fee SOL while a quote is built, so the lock can return immediately. */
export async function prepareHouse(collateralMicro: number, takerAddress?: string) {
  if (!chainStatus().ready) return;
  await ensureFeeVault(feeKeypair());
  await ensureKeelCollateral(collateralMicro);
  const taker = takerAddress ? tryPubkey(takerAddress) : null;
  if (taker && !taker.equals(loadPayer().publicKey)) await fundIfNeeded(loadPayer(), taker);
}

/** Mint to this owner's vault. The connected wallet signs, including when that wallet is the operator. */
export async function faucetForOwner(address: string, amountMicro: number, opts: { vaultOpen?: boolean } = {}) {
  if (!chainStatus().ready) return { signature: null as string | null };
  const ownerKey = tryPubkey(address);
  if (!ownerKey) return { signature: null as string | null };
  const payer = loadPayer();
  await fundIfNeeded(payer, ownerKey);
  const [vault] = vaultPda(ownerKey);
  const ixs: TransactionInstruction[] = [];
  if (!opts.vaultOpen && !(await accountExists(vault))) {
    ixs.push(openVaultIx(ownerKey, mintPubkey()));
  }
  ixs.push(faucetIx(ownerKey, mintPubkey(), amountMicro));
  return {
    signature: null as string | null,
    transaction: await serializeForOwner(ownerKey, ixs, ownerKey),
  };
}

export async function faucetTopUpForOwner(address: string) {
  if (!chainStatus().ready) return { amountMicro: 0 as const };
  const vault = await readVault(address);
  const amountMicro = faucetTopUpMicro(vault);
  if (amountMicro < 1) return { amountMicro: 0 as const, vault };
  const funded = await faucetForOwner(address, amountMicro, { vaultOpen: Boolean(vault) });
  return { amountMicro, vault, ...funded };
}

function partyAccounts(takerOwner: PublicKey, makerOwner: PublicKey, feeOwner: PublicKey) {
  const [taker] = vaultPda(takerOwner);
  const [maker] = vaultPda(makerOwner);
  const [fee] = vaultPda(feeOwner);
  const [takerTokens] = tokenPda(takerOwner);
  const [makerTokens] = tokenPda(makerOwner);
  const [feeTokens] = tokenPda(feeOwner);
  return { taker, maker, fee, takerTokens, makerTokens, feeTokens };
}

export async function lockParlayOnChain(
  stakeMicro: number,
  collateralMicro: number,
  feeMicro: number,
  takerAddress?: string,
  makerAddress?: string,
) {
  if (!chainStatus().ready) throw new Error("Devnet is not configured. Set SOLANA_PAYER_KEY and NEXT_PUBLIC_USDC_MINT in apps/web/.env.");
  const payer = loadPayer();
  const keel = keelKeypair(payer);
  const feeKp = feeKeypair(payer);
  await ensureKeelCollateral(collateralMicro);
  await ensureFeeVault(feeKp);
  const takerKey = tryPubkey(takerAddress ?? "");
  if (!takerKey) throw new Error("Sign in with a Solana wallet.");
  const makerOwner = tryPubkey(makerAddress ?? "") ?? keel.publicKey;
  const accounts = partyAccounts(takerKey, makerOwner, feeKp.publicKey);
  const [takerVault, makerVault] = await readAccounts([accounts.taker, accounts.maker, accounts.fee]);
  if (!takerVault) throw new Error("Deposit test USDC to open your vault first.");
  if (!makerVault) throw new Error("Quotes are unavailable right now. Try again in a moment.");
  const ix = new TransactionInstruction({
    programId: vaultProgram(),
    keys: [
      { pubkey: takerKey, isSigner: true, isWritable: false },
      { pubkey: accounts.taker, isSigner: false, isWritable: true },
      { pubkey: accounts.maker, isSigner: false, isWritable: true },
      { pubkey: accounts.fee, isSigner: false, isWritable: true },
      { pubkey: accounts.takerTokens, isSigner: false, isWritable: true },
      { pubkey: accounts.feeTokens, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([Buffer.from(IX.lockParlay), u64le(stakeMicro), u64le(collateralMicro), u64le(feeMicro)]),
  });
  houseCache.keelAt = 0;
  await fundIfNeeded(payer, takerKey);
  return { signature: null as string | null, transaction: await serializeForOwner(takerKey, [ix], takerKey) };
}

export async function readVault(address: string): Promise<VaultBalances | null> {
  const owner = tryPubkey(address);
  if (!owner) return null;
  const info = await readAccount(vaultPda(owner)[0]);
  if (!info) return null;
  const data = Buffer.from(info.data);
  let offset = 8;
  const vaultOwner = new PublicKey(data.subarray(offset, offset + 32)).toBase58();
  offset += 32;
  offset += 1;
  const gross = Number(data.readBigUInt64LE(offset));
  offset += 8;
  const locked = Number(data.readBigUInt64LE(offset));
  offset += 8;
  offset += 32;
  const tokenAccount = new PublicKey(data.subarray(offset, offset + 32)).toBase58();
  offset += 32;
  const faucetTaken = Number(data.readBigUInt64LE(offset));
  return { owner: vaultOwner, gross, locked, free: Math.max(0, gross - locked), tokenAccount, faucetTaken };
}

export async function confirmSignature(signature: string) {
  if (!signature) throw new Error("Missing transaction signature.");
  const conn = connection();
  const started = Date.now();
  while (Date.now() - started < 45_000) {
    try {
      const status = await rpcRetry(() => conn.getSignatureStatuses([signature]));
      const value = status.value[0];
      if (value?.err) throw new Error("On-chain transaction failed.");
      if (value?.confirmationStatus === "confirmed" || value?.confirmationStatus === "finalized") return;
    } catch (error) {
      if (!retryableRpc(error)) throw error;
      if (RPC_URL !== PUBLIC_DEVNET) {
        try {
          const status = await publicDevnetConnection().getSignatureStatuses([signature]);
          const value = status.value[0];
          if (value?.err) throw new Error("On-chain transaction failed.");
          if (value?.confirmationStatus === "confirmed" || value?.confirmationStatus === "finalized") return;
        } catch (fallback) {
          if (!retryableRpc(fallback)) throw fallback;
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 800));
  }
  throw new Error("Timed out waiting for the wallet transaction.");
}

function withdrawIx(owner: PublicKey, destination: PublicKey, amount: number) {
  const program = vaultProgram();
  const [vault] = vaultPda(owner, program);
  const [token] = tokenPda(owner, program);
  return new TransactionInstruction({
    programId: program,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: false },
      { pubkey: vault, isSigner: false, isWritable: true },
      { pubkey: token, isSigner: false, isWritable: true },
      { pubkey: destination, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([Buffer.from(IX.withdraw), u64le(amount)]),
  });
}

/** User signs withdraw; operator can pay the fee and create the destination ATA. */
export async function withdrawForOwner(address: string, amountMicro: number) {
  if (!chainStatus().ready) throw new Error("Chain is not ready.");
  const owner = tryPubkey(address);
  if (!owner) throw new Error("Connect a Solana wallet to withdraw.");
  if (amountMicro < 1) throw new Error("Enter an amount to withdraw.");
  const vault = await readVault(address);
  if (!vault) throw new Error("Open a vault with the faucet first.");
  if (vault.free < amountMicro) throw new Error("Not enough free USDC in your vault.");
  const payer = loadPayer();
  const mint = mintPubkey();
  const destination = getAssociatedTokenAddressSync(mint, owner);
  const ixs: TransactionInstruction[] = [];
  if (!(await accountExists(destination))) {
    ixs.push(createAssociatedTokenAccountInstruction(payer.publicKey, destination, owner, mint));
  }
  ixs.push(withdrawIx(owner, destination, amountMicro));
  return { transaction: await serializeForOwner(owner, ixs, payer.publicKey) };
}

export async function cashOutForOwner(
  stakeMicro: number,
  payoutMicro: number,
  bidMicro: number,
  takerAddress: string,
  makerAddress?: string,
) {
  if (!chainStatus().ready) throw new Error("Devnet is not configured. Set SOLANA_PAYER_KEY and NEXT_PUBLIC_USDC_MINT in apps/web/.env.");
  const takerKey = tryPubkey(takerAddress);
  if (!takerKey) throw new Error("Sign in with a Solana wallet.");
  const payer = loadPayer();
  const keel = keelKeypair(payer);
  const feeKp = feeKeypair(payer);
  await ensureFeeVault(feeKp);
  const makerOwner = tryPubkey(makerAddress ?? "") ?? keel.publicKey;
  const accounts = partyAccounts(takerKey, makerOwner, feeKp.publicKey);
  const [takerVault, makerVault] = await readAccounts([accounts.taker, accounts.maker, accounts.fee]);
  if (!takerVault) throw new Error("Deposit test USDC to open your vault first.");
  if (!makerVault) throw new Error("Quotes are unavailable right now. Try again in a moment.");
  const ix = new TransactionInstruction({
    programId: vaultProgram(),
    keys: [
      { pubkey: takerKey, isSigner: true, isWritable: false },
      { pubkey: accounts.taker, isSigner: false, isWritable: true },
      { pubkey: accounts.maker, isSigner: false, isWritable: true },
      { pubkey: accounts.fee, isSigner: false, isWritable: true },
      { pubkey: accounts.takerTokens, isSigner: false, isWritable: true },
      { pubkey: accounts.makerTokens, isSigner: false, isWritable: true },
      { pubkey: accounts.feeTokens, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([Buffer.from(IX.cashOut), u64le(stakeMicro), u64le(payoutMicro), u64le(bidMicro)]),
  });
  houseCache.keelAt = 0;
  await fundIfNeeded(payer, takerKey);
  return { signature: null as string | null, transaction: await serializeForOwner(takerKey, [ix], takerKey) };
}

export async function settleOnChain(
  kind: 0 | 1 | 2,
  stakeMicro: number,
  payoutMicro: number,
  takerAddress?: string,
  makerAddress?: string,
) {
  if (!chainStatus().ready) throw new Error("Devnet is not configured. Set SOLANA_PAYER_KEY and NEXT_PUBLIC_USDC_MINT in apps/web/.env.");
  const takerKey = tryPubkey(takerAddress ?? "");
  if (!takerKey) throw new Error("Sign in with a Solana wallet.");
  const payer = loadPayer();
  const keel = keelKeypair(payer);
  const feeKp = feeKeypair(payer);
  await ensureVault(feeKp);
  const makerOwner = tryPubkey(makerAddress ?? "") ?? keel.publicKey;
  const accounts = partyAccounts(takerKey, makerOwner, feeKp.publicKey);
  if (!(await accountExists(accounts.taker))) throw new Error("Vault not found for this wallet.");
  if (!(await accountExists(accounts.maker))) throw new Error("Maker vault is missing.");
  return send(payer, [], [
    new TransactionInstruction({
      programId: vaultProgram(),
      keys: [
        { pubkey: payer.publicKey, isSigner: true, isWritable: false },
        { pubkey: accounts.taker, isSigner: false, isWritable: true },
        { pubkey: accounts.maker, isSigner: false, isWritable: true },
        { pubkey: accounts.fee, isSigner: false, isWritable: true },
        { pubkey: accounts.takerTokens, isSigner: false, isWritable: true },
        { pubkey: accounts.makerTokens, isSigner: false, isWritable: true },
        { pubkey: accounts.feeTokens, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: Buffer.concat([Buffer.from(IX.settle), Buffer.from([kind]), u64le(stakeMicro), u64le(payoutMicro)]),
    }),
  ]);
}

export async function createTestMint() {
  const payer = loadPayer();
  const conn = connection();
  const mint = await createMint(conn as never, payer, payer.publicKey, null, 6);
  const [authority] = faucetPda();
  await setAuthority(conn as never, payer, mint, payer, AuthorityType.MintTokens, authority);
  return mint.toBase58();
}

export async function bootstrapVaults(amountMicro = 1_000_000_000) {
  const payer = loadPayer();
  const house = houseKeypair(payer);
  const fee = feeKeypair(payer);
  const mint = mintPubkey();
  await ensureVault(payer, mint);
  await ensureVault(house, mint);
  await ensureVault(fee, mint);
  const keel = keelKeypair(payer);
  await ensureVault(keel, mint);
  const user = await faucetOnChain(amountMicro, payer);
  const maker = await faucetOnChain(amountMicro, house);
  const keelSig = await faucetOnChain(amountMicro, keel);
  return { user, maker, keel: keelSig, mint: mint.toBase58(), keelOwner: keel.publicKey.toBase58() };
}
