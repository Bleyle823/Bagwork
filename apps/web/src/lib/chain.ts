import { createHash } from "crypto";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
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

export function connection() {
  return new Connection(RPC_URL, "confirmed");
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

async function rpcRetry<T>(run: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      return await run();
    } catch (error) {
      last = error;
      const text = error instanceof Error ? error.message : String(error);
      if (!/429|Too Many|failed to fetch|ECONNRESET|timed out/i.test(text) || attempt === 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** attempt));
    }
  }
  throw last instanceof Error ? last : new Error("RPC failed.");
}

async function send(payer: Keypair, extraSigners: Keypair[], ixs: TransactionInstruction[]) {
  const conn = connection();
  return rpcRetry(async () => {
    const tx = new Transaction().add(...ixs);
    return sendAndConfirmTransaction(conn, tx, [payer, ...extraSigners], { commitment: "confirmed" });
  });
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
  return Boolean(await rpcRetry(() => connection().getAccountInfo(pubkey, "confirmed")));
}

async function fundIfNeeded(payer: Keypair, dest: PublicKey, lamports = 50_000_000) {
  const info = await rpcRetry(() => connection().getAccountInfo(dest, "confirmed"));
  if (info && info.lamports >= lamports) return;
  await send(payer, [], [SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: dest, lamports })]);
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
  tx.recentBlockhash = (await conn.getLatestBlockhash("confirmed")).blockhash;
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

/** Mint to Keel until free balance covers collateral, or the faucet lifetime is spent. */
export async function ensureKeelCollateral(collateralMicro: number) {
  if (!chainStatus().ready || collateralMicro <= 0) return;
  const keel = keelKeypair();
  await ensureVault(keel);
  const owner = keel.publicKey.toBase58();
  for (let i = 0; i < 12; i++) {
    const vault = await readVault(owner);
    const free = vault?.free ?? 0;
    if (free >= collateralMicro) return;
    const room = Math.max(0, FAUCET_LIFETIME_MICRO - (vault?.faucetTaken ?? 0));
    const mintAmount = Math.min(FAUCET_CAP_MICRO, room, Math.max(1, collateralMicro - free));
    if (mintAmount < 1) throw new Error("Quotes are unavailable right now. Try again in a moment.");
    await faucetOnChain(mintAmount, keel);
  }
  const vault = await readVault(owner);
  if (!vault || vault.free < collateralMicro) throw new Error("Quotes are unavailable right now. Try again in a moment.");
}

/** Mint to this owner's vault. If we do not hold the key, return an unsigned tx for the connected wallet. */
export async function faucetForOwner(address: string, amountMicro: number) {
  if (!chainStatus().ready) return { signature: null as string | null };
  const ownerKey = tryPubkey(address);
  if (!ownerKey) return { signature: null as string | null };
  const payer = loadPayer();
  if (ownerKey.equals(payer.publicKey)) {
    const signature = await faucetOnChain(amountMicro, payer);
    return { signature };
  }
  await fundIfNeeded(payer, ownerKey);
  const [vault] = vaultPda(ownerKey);
  const ixs: TransactionInstruction[] = [];
  if (!(await accountExists(vault))) {
    ixs.push(openVaultIx(ownerKey, mintPubkey()));
  }
  ixs.push(faucetIx(ownerKey, mintPubkey(), amountMicro));
  const opensVault = ixs.some((ix) => ix.data.subarray(0, 8).equals(Buffer.from(IX.openVault)));
  return {
    signature: null as string | null,
    transaction: await serializeForOwner(ownerKey, ixs, opensVault ? ownerKey : payer.publicKey),
  };
}

export async function faucetTopUpForOwner(address: string) {
  if (!chainStatus().ready) return { amountMicro: 0 as const };
  const vault = await readVault(address);
  const amountMicro = faucetTopUpMicro(vault);
  if (amountMicro < 1) return { amountMicro: 0 as const, vault };
  const funded = await faucetForOwner(address, amountMicro);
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
  await ensureVault(feeKp);
  const takerKey = tryPubkey(takerAddress ?? "");
  if (!takerKey) throw new Error("Sign in with a Solana wallet.");
  const makerOwner = tryPubkey(makerAddress ?? "") ?? keel.publicKey;
  const accounts = partyAccounts(takerKey, makerOwner, feeKp.publicKey);
  if (!(await accountExists(accounts.taker))) throw new Error("Deposit test USDC to open your vault first.");
  if (!(await accountExists(accounts.maker))) throw new Error("Quotes are unavailable right now. Try again in a moment.");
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
  if (takerKey.equals(payer.publicKey)) {
    const signature = await send(payer, [], [ix]);
    return { signature };
  }
  return { signature: null as string | null, transaction: await serializeForOwner(takerKey, [ix], payer.publicKey) };
}

export async function readVault(address: string): Promise<VaultBalances | null> {
  const owner = tryPubkey(address);
  if (!owner) return null;
  const info = await rpcRetry(() => connection().getAccountInfo(vaultPda(owner)[0], "confirmed"));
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
    const status = await rpcRetry(() => conn.getSignatureStatuses([signature]));
    const value = status.value[0];
    if (value?.err) throw new Error("On-chain transaction failed.");
    if (value?.confirmationStatus === "confirmed" || value?.confirmationStatus === "finalized") return;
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
  await ensureVault(feeKp);
  const makerOwner = tryPubkey(makerAddress ?? "") ?? keel.publicKey;
  const accounts = partyAccounts(takerKey, makerOwner, feeKp.publicKey);
  if (!(await accountExists(accounts.taker))) throw new Error("Deposit test USDC to open your vault first.");
  if (!(await accountExists(accounts.maker))) throw new Error("Quotes are unavailable right now. Try again in a moment.");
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
  if (takerKey.equals(payer.publicKey)) {
    return { signature: await send(payer, [], [ix]) };
  }
  return { signature: null as string | null, transaction: await serializeForOwner(takerKey, [ix], payer.publicKey) };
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
