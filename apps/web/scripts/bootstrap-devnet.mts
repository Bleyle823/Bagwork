import { readFileSync, writeFileSync } from "fs";
import { join } from "path";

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

const { bootstrapVaults, createTestMint, loadPayer } = await import("../src/lib/chain.ts");

function setEnv(file: string, key: string, value: string) {
  const path = join(root, file);
  let text = readFileSync(path, "utf8");
  if (new RegExp(`^${key}=`, "m").test(text)) {
    text = text.replace(new RegExp(`^${key}=.*$`, "m"), `${key}=${value}`);
  } else {
    text += `\n${key}=${value}\n`;
  }
  writeFileSync(path, text);
}

const payer = loadPayer();
console.log(JSON.stringify({ payer: payer.publicKey.toBase58() }));
const mint = process.env.NEXT_PUBLIC_USDC_MINT?.trim() || (await createTestMint());
setEnv(".env", "NEXT_PUBLIC_USDC_MINT", mint);
setEnv("apps/web/.env", "NEXT_PUBLIC_USDC_MINT", mint);
process.env.NEXT_PUBLIC_USDC_MINT = mint;
const result = await bootstrapVaults(1_000_000_000);
console.log(JSON.stringify({ mint, ...result }));
