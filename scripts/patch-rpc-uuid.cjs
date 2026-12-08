const fs = require("fs");
const path = require("path");

const needle = "var uuid = require('uuid');";
const replacement =
  "var uuid = { v1() { return Date.now().toString(16) + Math.random().toString(16).slice(2); } };";

const skip = new Set([".git", ".next", "dist", "target", "out", "coverage"]);

function walk(dir, depth) {
  if (depth > 14) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || skip.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.name === "rpc-websockets") {
      const file = path.join(full, "dist", "index.cjs");
      patch(file);
      continue;
    }
    walk(full, depth + 1);
  }
}

function patch(file) {
  if (!fs.existsSync(file)) return;
  const source = fs.readFileSync(file, "utf8");
  if (!source.includes(needle)) return;
  fs.writeFileSync(file, source.replace(needle, replacement));
  console.log(`patched ${path.relative(process.cwd(), file)}`);
}

walk(path.resolve(__dirname, ".."), 0);
