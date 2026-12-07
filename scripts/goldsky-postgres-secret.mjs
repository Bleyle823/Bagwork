#!/usr/bin/env node
/** Create Goldsky JDBC secret BAGWORK_POSTGRES from DATABASE_URL or DATABASE_URL_DIRECT. */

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

function directConnectionUrl(raw) {
  const direct = process.env.DATABASE_URL_DIRECT;
  if (direct) return new URL(direct);

  const url = new URL(raw);
  if (url.hostname.includes("pooler.supabase.com")) {
    const ref =
      process.env.SUPABASE_PROJECT_REF ||
      (url.username.includes(".") ? url.username.split(".").slice(1).join(".") : "");
    if (!ref) {
      console.error("Supabase pooler URL: set DATABASE_URL_DIRECT or SUPABASE_PROJECT_REF");
      process.exit(1);
    }
    url.hostname = `db.${ref}.supabase.co`;
    url.port = "5432";
    if (url.username.includes(".")) {
      url.username = url.username.split(".")[0];
    }
    return url;
  }

  url.hostname = url.hostname.replace("-pooler", "");
  return url;
}

loadEnv(join(process.cwd(), ".env"));
loadEnv(join(process.cwd(), "apps/web/.env"));

const raw = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;
if (!raw) {
  console.error("DATABASE_URL or DATABASE_URL_DIRECT is missing");
  process.exit(1);
}

const bin = goldskyBin();
const secretName = process.env.GOLDSKY_POSTGRES_SECRET || "BAGWORK_POSTGRES";
const listed = spawnSync(process.execPath, [bin, "secret", "list"], { encoding: "utf8" });
if (listed.status === 0 && `${listed.stdout}${listed.stderr}`.includes(secretName)) {
  console.log(`Goldsky secret ${secretName} already exists`);
  process.exit(0);
}

const url = directConnectionUrl(raw);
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

const created = spawnSync(
  process.execPath,
  [bin, "secret", "create", "--name", secretName, "--value", JSON.stringify(secret), "--description", "Bagwork Supabase Postgres direct"],
  { encoding: "utf8" },
);
if (created.status !== 0) {
  const message = redact(`${created.stderr || ""}\n${created.stdout || ""}`.trim() || created.error?.message || "goldsky secret create failed");
  console.error(message.slice(0, 400));
  process.exit(created.status || 1);
}
console.log(`Goldsky secret ${secretName} created`);