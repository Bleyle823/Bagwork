import { readFileSync } from "fs";
import { join } from "path";
import { PublicKey } from "@solana/web3.js";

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

const {
  cashOutForOwner,
  chainStatus,
  connection,
  ensureVault,
  faucetOnChain,
  feeKeypair,
  keelKeypair,
  loadPayer,
  lockParlayOnChain,
  readVault,
  settleOnChain,
  tokenPda,
} = await import("../src/lib/chain.ts");

function explorerTx(signature: string) {
  const cluster = process.env.NEXT_PUBLIC_SOLANA_CLUSTER ?? "devnet";
  return `https://explorer.solana.com/tx/${signature}?cluster=${cluster}`;
}

function expect(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

async function snap(owner: string) {
  const vault = await readVault(owner);
  expect(vault, `Missing vault for ${owner}`);
  const [token] = tokenPda(new PublicKey(owner));
  const tokens = await connection().getTokenAccountBalance(token, "confirmed");
  return {
    gross: vault.gross,
    locked: vault.locked,
    free: vault.free,
    tokens: Number(tokens.value.amount),
  };
}

const chain = chainStatus();
if (!chain.ready) {
  throw new Error("Set SOLANA_PAYER_KEY and NEXT_PUBLIC_USDC_MINT in apps/web/.env");
}

const stake = 4_000_000;
const collateral = 8_000_000;
const fee = 40_000;
const payout = stake + collateral;
const bid = stake + 2_000_000;
const profitFee = Math.floor(2_000_000 * 100 / 10_000);
const winFee = Math.floor(collateral * 100 / 10_000);

const payer = loadPayer();
const keel = keelKeypair(payer);
const feeKp = feeKeypair(payer);
const taker = payer.publicKey.toBase58();
const maker = keel.publicKey.toBase58();
const feeOwner = feeKp.publicKey.toBase58();

await ensureVault(payer);
await ensureVault(keel);
await ensureVault(feeKp);

const need = async (owner: string, minFree: number, faucetOwner: typeof payer) => {
  const vault = await readVault(owner);
  if (vault && vault.free >= minFree) return vault;
  await faucetOnChain(50_000_000, faucetOwner);
  return readVault(owner);
};

expect(await need(taker, stake + fee, payer), "Payer vault still empty after faucet.");
expect(await need(maker, collateral + 2_000_000, keel), "Keel vault still empty after faucet.");

const beforeLock = {
  taker: await snap(taker),
  maker: await snap(maker),
  fee: await snap(feeOwner),
};

const lock = await lockParlayOnChain(stake, collateral, fee, taker, maker);
expect(lock.signature, "Expected a payer-signed lock_parlay.");

const afterLock = {
  taker: await snap(taker),
  maker: await snap(maker),
  fee: await snap(feeOwner),
};
expect(afterLock.taker.locked === beforeLock.taker.locked + stake, "Lock did not raise taker locked.");
expect(afterLock.maker.locked === beforeLock.maker.locked + collateral, "Lock did not raise maker locked.");
expect(afterLock.taker.free === beforeLock.taker.free - stake - fee, "Lock did not drop taker free by stake+fee.");
expect(afterLock.fee.gross === beforeLock.fee.gross + fee, "Lock did not credit the fee vault.");
expect(afterLock.taker.tokens === beforeLock.taker.tokens - fee, "Lock did not transfer the fee in tokens.");
expect(afterLock.fee.tokens === beforeLock.fee.tokens + fee, "Fee vault tokens did not rise on lock.");

const cashed = await cashOutForOwner(stake, payout, bid, taker, maker);
expect(cashed.signature, "Expected a payer-signed cash_out.");

const afterCash = {
  taker: await snap(taker),
  maker: await snap(maker),
  fee: await snap(feeOwner),
};
expect(afterCash.taker.locked === beforeLock.taker.locked, "Cash-out left taker locked.");
expect(afterCash.maker.locked === beforeLock.maker.locked, "Cash-out left maker locked.");
expect(afterCash.taker.free === beforeLock.taker.free - fee + (bid - stake - profitFee), "Cash-out free balance is wrong.");
expect(afterCash.fee.tokens === afterLock.fee.tokens + profitFee, "Cash-out profit fee did not land in tokens.");

expect(await need(maker, collateral, keel), "Maker vault empty before settle.");
const beforeSettleLock = await snap(taker);
const lock2 = await lockParlayOnChain(stake, collateral, fee, taker, maker);
expect(lock2.signature, "Expected a second lock_parlay.");
const settle = await settleOnChain(0, stake, payout, taker, maker);
expect(settle, "Win settle did not land.");

const afterSettle = await snap(taker);
expect(afterSettle.locked === beforeSettleLock.locked, "Win settle left taker locked.");
expect(
  afterSettle.free === beforeSettleLock.free - fee + (collateral - winFee),
  `Win settle free balance is wrong: got ${afterSettle.free}, want ${beforeSettleLock.free - fee + (collateral - winFee)}.`,
);

console.log(
  JSON.stringify(
    {
      ok: true,
      mode: chain.mode,
      publicRpc: chain.publicRpc,
      taker,
      maker,
      lock: lock.signature,
      cashOut: cashed.signature,
      lock2: lock2.signature,
      settle,
      lockExplorer: explorerTx(lock.signature!),
      cashOutExplorer: explorerTx(cashed.signature!),
      settleExplorer: explorerTx(settle),
      afterLockFree: afterLock.taker.free,
      afterCashFree: afterCash.taker.free,
      afterSettleFree: afterSettle.free,
    },
    null,
    2,
  ),
);
