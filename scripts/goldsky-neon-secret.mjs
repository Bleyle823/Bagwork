#!/usr/bin/env node
/** Create Goldsky JDBC secret BAGWORK_NEON from DATABASE_URL without printing it. */

import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

function loadEnv(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const cut = trimmed.indexOf("=");
    if (cut < 1) continue;
    const key = trimmed.slice(0, cut);
    let value = trimmed.slice(cut + 1);
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

function redact(text) {
  return text
    .replace(/npg_[A-Za-z0-9]+/g, "npg_***")
    .replace(/"password":"[^"]*"/g, '"password":"***"')
    .replace(/password:[^,}\s]*/gi, "password:***");
}

function goldskyBin() {
  const candidates = [
    join("C:/nvm4w/nodejs/node_modules/@goldskycom/cli/bin/goldsky"),
    join(process.env.APPDATA || "", "npm/node_modules/@goldskycom/cli/bin/goldsky"),
  ];
  return candidates.find((path) => existsSync(path)) || "goldsky";
}

loadEnv(join(process.cwd(), ".env"));
loadEnv(join(process.cwd(), "apps/web/.env"));

const raw = process.env.DATABASE_URL;
if (!raw) {
  console.error("DATABASE_URL is missing");
  process.exit(1);
}

const bin = goldskyBin();
const listed = spawnSync(process.execPath, [bin, "secret", "list"], { encoding: "utf8" });
const secretName = process.env.GOLDSKY_POSTGRES_SECRET || "BAGWORK_NEON";
if (listed.status === 0 && `${listed.stdout}${listed.stderr}`.includes(secretName)) {
  console.log(`Goldsky secret ${secretName} already exists`);
  process.exit(0);
}

const url = new URL(raw);
url.hostname = url.hostname.replace("-pooler", "");
const secret = {
  type: "jdbc",
  protocol: "postgres",
  host: url.hostname,
  port: Number(url.port || 5432),
  databaseName: decodeURIComponent(url.pathname.replace(/^\//, "").split("?")[0] || "postgres"),
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  ssl: true,
};

const created = spawnSync(process.execPath, [bin, "secret", "create", "--name", secretName, "--value", JSON.stringify(secret), "--description", "Bagwork Postgres direct"], {
  encoding: "utf8",
});
if (created.status !== 0) {
  const message = redact(`${created.stderr || ""}\n${created.stdout || ""}`.trim() || created.error?.message || "goldsky secret create failed");
  console.error(message.slice(0, 400));
  process.exit(created.status || 1);
}
console.log(`Goldsky secret ${secretName} created`);
