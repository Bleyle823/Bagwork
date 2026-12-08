import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

export const HOUSE_ID = "00000000-0000-4000-8000-0000000000a1";

export function openPool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing");
  const url = new URL(process.env.DATABASE_URL);
  const host = url.hostname;
  const mode = url.searchParams.get("sslmode");
  url.searchParams.delete("sslmode");
  url.searchParams.delete("channel_binding");
  const hosted = host.endsWith(".supabase.com") || host.endsWith(".pooler.supabase.com");
  const pool = new pg.Pool({
    connectionString: url.toString(),
    max: 6,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 8_000,
    allowExitOnIdle: false,
    ssl: mode === "disable" ? undefined : { rejectUnauthorized: !hosted },
  });
  pool.on("error", (error) => {
    console.error(JSON.stringify({ at: new Date().toISOString(), kind: "pg", message: error.message }));
  });
  pool.on("connect", (client) => {
    client.on("error", (error) => {
      console.error(JSON.stringify({ at: new Date().toISOString(), kind: "pg-client", message: error.message }));
    });
  });
  return pool;
}

function migrationPath() {
  const dirs = [
    join(process.cwd(), "migrations"),
    join(process.cwd(), "../../migrations"),
    join(process.cwd(), "../web/migrations"),
  ];
  return dirs.find((dir) => existsSync(join(dir, "003_indexer.sql")) || existsSync(join(dir, "004_maker.sql")));
}

export async function applyIndexerSchema(pool: pg.Pool) {
  const dir = migrationPath();
  if (!dir) throw new Error("migrations/003_indexer.sql is missing");
  for (const name of ["003_indexer.sql", "004_maker.sql"]) {
    if (!existsSync(join(dir, name))) continue;
    const sql = readFileSync(join(dir, name), "utf8");
    const statements = sql
      .split(/;\s*\n/)
      .map((chunk) => chunk.trim())
      .filter((chunk) => chunk.length > 0 && !chunk.startsWith("--"));
    for (const statement of statements) {
      await pool.query(statement.endsWith(";") ? statement : `${statement};`);
    }
  }
}

export async function cursor(pool: pg.Pool, name: string) {
  const result = await pool.query(`SELECT value FROM indexer_cursors WHERE name = $1`, [name]);
  return (result.rows[0]?.value as string | undefined) ?? null;
}

export async function setCursor(pool: pg.Pool, name: string, value: string) {
  await pool.query(
    `INSERT INTO indexer_cursors (name, value, updated_at) VALUES ($1,$2,now())
     ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [name, value],
  );
}
