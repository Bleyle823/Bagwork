import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";

const home = homedir();
const solana = join(home, ".cache", "solana", "v1.48", "platform-tools", "rust", "bin", "rustc.exe");
const gnu = join(home, ".rustup", "toolchains", "stable-x86_64-pc-windows-gnu", "bin", "rustc.exe");

let args = process.argv.slice(2);
if (args[0] && /rustc(\.exe)?$/i.test(args[0])) {
  args = args.slice(1);
}

const has = (value) => args.includes(value);
const sbf = args.some((arg) => arg.includes("sbpf") && arg.includes("solana"));
const targetList = has("--print") && args.some((arg) => arg === "target-list");
const rustc = sbf || targetList ? solana : gnu;

const result = spawnSync(rustc, args, { stdio: "inherit", windowsHide: true });
if (result.error) {
  process.stderr.write(`${result.error.message}\n`);
  process.exit(1);
}
process.exit(result.status ?? 1);
