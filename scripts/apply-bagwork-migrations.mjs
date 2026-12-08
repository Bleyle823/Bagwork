#!/usr/bin/env node
/** Apply 001–007 SQL migrations to DATABASE_URL (Supabase direct or pooler). Never logs the URL. */

import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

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

loadEnv(join(root, ".env"));
loadEnv(join(root, "apps/web/.env"));

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is missing (set in apps/web/.env or env)");
  process.exit(1);
}

function migrationDir() {
  const dirs = [join(root, "migrations"), join(root, "apps/web/migrations")];
  const dir = dirs.find((path) => existsSync(join(path, "001_init.sql")));
  if (!dir) {
    console.error("migrations/001_init.sql not found");
    process.exit(1);
  }
  return dir;
}

function splitSql(sql) {
  const statements = [];
  let buffer = "";
  let dollar = false;
  for (const raw of sql.split("\n")) {
    const line = raw.trim();
    if (!dollar && (line.startsWith("--") || line.length === 0)) continue;
    const marks = raw.split("$$").length - 1;
    if (marks % 2 === 1) dollar = !dollar;
    buffer += `${raw}\n`;
    if (!dollar && line.endsWith(";")) {
      statements.push(buffer.trim());
      buffer = "";
    }
  }
  return statements;
}

async function applyFile(client, name) {
  const path = join(migrationDir(), name);
  if (!existsSync(path)) return;
  const statements = splitSql(readFileSync(path, "utf8"));
  for (const statement of statements) {
    await client.query(statement);
  }
  console.log(`applied ${name} (${statements.length} statements)`);
}

const pool = new pg.Pool({ connectionString, max: 1, ssl: { rejectUnauthorized: false } });
const client = await pool.connect();
try {
  await applyFile(client, "001_init.sql");
  await applyFile(client, "002_rfq.sql");
  await applyFile(client, "003_indexer.sql");
  await applyFile(client, "004_maker.sql");
  await applyFile(client, "005_account_identities.sql");
  await applyFile(client, "006_substreams_chain.sql");
  await applyFile(client, "007_drop_goldsky_schema.sql");
  await client.query(`SELECT 1 FROM questions LIMIT 1`);
  console.log("bagwork migrations ok");
} finally {
  client.release();
  await pool.end();
}