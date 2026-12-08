#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
for (const rel of [".env", "apps/web/.env"]) {
  const path = join(root, rel);
  if (!existsSync(path)) continue;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const cut = trimmed.indexOf("=");
    if (cut < 1) continue;
    const key = trimmed.slice(0, cut);
    if (!process.env[key]) process.env[key] = trimmed.slice(cut + 1);
  }
}

const { pmxtConfigured, polymarketClient } = await import("../apps/web/packages/venues/src/pmxt-bridge.ts");
if (!pmxtConfigured()) {
  console.error("PMXT not configured (set PMXT_API_KEY in apps/web/.env)");
  process.exit(1);
}
const poly = await polymarketClient();
const markets = await poly.fetchMarkets({ limit: 1, query: "nba" });
console.log("pmxt ok:", markets.length, markets[0]?.title?.slice(0, 60) ?? "(no title)");