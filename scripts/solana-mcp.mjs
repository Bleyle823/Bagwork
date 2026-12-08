import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function readEnvFile(path) {
  let text = "";
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return {};
  }
  const parsed = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    parsed[key] = value;
  }
  return parsed;
}

const fileEnv = readEnvFile(join(root, ".env"));
const privateKey = process.env.SOLANA_PRIVATE_KEY || fileEnv.SOLANA_PRIVATE_KEY;
const rpcUrl = process.env.SOLANA_RPC_URL || fileEnv.SOLANA_RPC_URL || process.env.RPC_URL || fileEnv.RPC_URL;

if (!privateKey) {
  console.error("SOLANA_PRIVATE_KEY is missing from the root .env.");
  process.exit(1);
}

const require = createRequire(import.meta.url);
const pkgPath = require.resolve("solana-mcp/package.json");
const pkg = require(pkgPath);
const binField = pkg.bin;
const relativeBin =
  typeof binField === "string" ? binField : binField?.["solana-mcp"] ?? Object.values(binField ?? {})[0];
if (!relativeBin) {
  console.error("solana-mcp is installed but has no executable.");
  process.exit(1);
}

const child = spawn(process.execPath, [join(dirname(pkgPath), relativeBin)], {
  cwd: root,
  stdio: "inherit",
  env: {
    ...process.env,
    SOLANA_PRIVATE_KEY: privateKey,
    RPC_URL: rpcUrl || "https://api.devnet.solana.com",
  },
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
