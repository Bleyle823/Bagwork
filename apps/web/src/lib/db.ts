import { existsSync, mkdirSync, readFileSync } from "fs";
import { join } from "path";
import { randomUUID } from "crypto";
import { PGlite } from "@electric-sql/pglite";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { HOUSE_ADDRESS, HOUSE_ID } from "./catalog";
import { loadVenues, type RemoteQuestion } from "@bagwork/venues";
import { execute, type Book, type Resting, type Snap } from "@bagwork/engine";
import { dollarsToMicro } from "./money";
import { cashoutBid, exclusionOverlap, legTenths, quoteCombo, takerFee, type QuoteLeg } from "@bagwork/engine";
import type {
  BoardQuery,
  CandlePoint,
  ComboView,
  FillView,
  OrderView,
  OutcomeView,
  PositionView,
  QuestionView,
  SessionView,
} from "./types";

const connectionString = process.env.DATABASE_URL;

function poolOptions(raw: string) {
  const url = new URL(raw);
  const host = url.hostname;
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1";
  const mode = url.searchParams.get("sslmode");
  url.searchParams.delete("sslmode");
  url.searchParams.delete("channel_binding");
  const ssl = !local && mode !== "disable" ? { rejectUnauthorized: true } : undefined;
  return { connectionString: url.toString(), max: 5, connectionTimeoutMillis: 8_000, ssl };
}

type LocalBook = { db: PGlite; queue: Promise<unknown>; ready: Promise<void> | null };
const shared = globalThis as typeof globalThis & { __bagworkBook?: LocalBook };

function book(): LocalBook {
  if (!shared.__bagworkBook) {
    const dir = join(process.cwd(), ".data", "bagwork");
    mkdirSync(dir, { recursive: true });
    shared.__bagworkBook = { db: new PGlite(dir), queue: Promise.resolve(), ready: null };
  }
  return shared.__bagworkBook;
}

function localPool(): Pool {
  const local = book();
  const enqueue = <T,>(task: () => Promise<T>) => {
    const run = local.queue.then(task, task);
    local.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
  const client = {
    query(text: string, params: unknown[] = []) {
      return enqueue(async () => {
        const result = await local.db.query<QueryResultRow>(text, params as never[]);
        return { rows: result.rows };
      });
    },
    release() {},
    connect() {
      return Promise.resolve(client);
    },
  };
  return client as unknown as Pool;
}

const remotePool = connectionString ? new Pool(poolOptions(connectionString)) : null;
let filePool: Pool | null = null;
let pendingRemote: Promise<void> | null = null;

function getPool(): Pool {
  if (remotePool) return remotePool;
  if (!filePool) filePool = localPool();
  return filePool;
}

export const pool = new Proxy({} as Pool, {
  get(_target, prop, receiver) {
    const real = getPool() as unknown as Record<PropertyKey, unknown>;
    const value = Reflect.get(real, prop, receiver);
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(real) : value;
  },
});

function splitSql(sql: string): string[] {
  const statements: string[] = [];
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

async function run(client: PoolClient | Pool, text: string, params: unknown[] = []) {
  return client.query(text, params);
}

function rethrow(error: unknown): never {
  if (error instanceof Error && !("code" in error)) throw error;
  console.error("bagwork db", error instanceof Error ? error.name : "error");
  throw new Error("The book is unavailable.");
}

let rolledAt = 0;

async function bootstrap() {
  const candidates = [
    join(process.cwd(), "migrations/001_init.sql"),
    join(process.cwd(), "apps/web/migrations/001_init.sql"),
    join(process.cwd(), "../../migrations/001_init.sql"),
  ];
  const sqlPath = candidates.find((path) => existsSync(path));
  if (!sqlPath) throw new Error("migrations/001_init.sql is missing");
  const sql = readFileSync(sqlPath, "utf8");
  const client = await pool.connect();
  try {
    for (const statement of splitSql(sql)) {
      await client.query(statement);
    }
    await ensureHouse(client);
  } finally {
    client.release();
  }
}

export async function ready() {
  const local = remotePool ? null : book();
  if (local) {
    if (!local.ready) {
      local.ready = bootstrap().catch((error) => {
        local.ready = null;
        throw error;
      });
    }
    await local.ready;
  } else if (!pendingRemote) {
    pendingRemote = bootstrap().catch((error) => {
      pendingRemote = null;
      throw error;
    });
    await pendingRemote;
  } else {
    await pendingRemote;
  }
  if (Date.now() - rolledAt > 20_000) {
    rolledAt = Date.now();
    try {
      await syncMarkets();
    } catch (error) {
      console.error("bagwork venues", error instanceof Error ? error.name : "error");
    }
  }
}

async function ensureHouse(client: PoolClient) {
  await run(client, `INSERT INTO accounts (id, address, display_name, cash_micro) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING`, [
    HOUSE_ID,
    HOUSE_ADDRESS,
    "Bagwork book",
    50_000_000_000_000,
  ]);
}


let syncedAt = 0;
let syncing: Promise<void> | null = null;

async function writeMarkets(questions: RemoteQuestion[]) {
  await withTx(async (client) => {
    await ensureHouse(client);
    await client.query(`DELETE FROM questions WHERE source IS NULL OR source = 'catalog'`);
    await client.query(
      `DELETE FROM questions q
       WHERE q.source IN ('polymarket', 'kalshi')
         AND NOT EXISTS (
           SELECT 1 FROM share_positions s
           JOIN outcomes o ON o.id = s.outcome_id
           WHERE o.question_id = q.id AND s.account_id <> $1 AND s.shares_micro > 0
         )
         AND NOT EXISTS (
           SELECT 1 FROM orders r WHERE r.question_id = q.id AND r.status = 'open'
         )`,
      [HOUSE_ID],
    );
    await client.query(`UPDATE questions SET featured = false WHERE featured = true`);
    for (const question of questions) {
      await client.query(
        `INSERT INTO questions (id, slug, title, category, subcategory, kind, status, closes_at, volume_micro, rewards, frequency, featured, image_url, source, external_id, meta)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,false,$10,$11,$12,$13,$14,$15::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           category = EXCLUDED.category,
           subcategory = EXCLUDED.subcategory,
           kind = EXCLUDED.kind,
           status = EXCLUDED.status,
           closes_at = EXCLUDED.closes_at,
           volume_micro = GREATEST(questions.volume_micro, EXCLUDED.volume_micro),
           frequency = EXCLUDED.frequency,
           featured = EXCLUDED.featured,
           image_url = EXCLUDED.image_url,
           source = EXCLUDED.source,
           external_id = EXCLUDED.external_id,
           meta = EXCLUDED.meta`,
        [
          question.id,
          question.slug,
          question.title,
          question.category,
          question.subcategory,
          question.kind,
          question.status,
          question.closesAt ? new Date(question.closesAt) : null,
          Math.round(question.volume * 1_000_000),
          question.frequency,
          question.featured,
          question.imageUrl,
          question.source,
          question.externalId,
          JSON.stringify({ exclusionKeys: question.exclusionKeys ?? [question.id] }),
        ],
      );
      for (const [index, outcome] of question.outcomes.entries()) {
        await client.query(
          `INSERT INTO outcomes (id, question_id, name, short_name, price_tenths, color, sort_order, badge, pin, image_url)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name,
             short_name = EXCLUDED.short_name,
             price_tenths = EXCLUDED.price_tenths,
             color = EXCLUDED.color,
             sort_order = EXCLUDED.sort_order,
             badge = EXCLUDED.badge,
             pin = EXCLUDED.pin,
             image_url = EXCLUDED.image_url`,
          [outcome.id, question.id, outcome.name, outcome.shortName, outcome.priceTenths, outcome.color, index, outcome.badge, outcome.pin, outcome.imageUrl],
        );
        await client.query(
          `INSERT INTO share_positions (account_id, outcome_id, shares_micro, cost_micro)
           VALUES ($1,$2,$3,0)
           ON CONFLICT (account_id, outcome_id) DO NOTHING`,
          [HOUSE_ID, outcome.id, 2_000_000_000_000],
        );
        await client.query(
          `INSERT INTO candles (outcome_id, ts, price_tenths) VALUES ($1, date_trunc('minute', now()), $2)
           ON CONFLICT (outcome_id, ts) DO UPDATE SET price_tenths = EXCLUDED.price_tenths`,
          [outcome.id, outcome.priceTenths],
        );
        for (const sample of outcome.history ?? []) {
          await client.query(
            `INSERT INTO candles (outcome_id, ts, price_tenths) VALUES ($1, $2, $3)
             ON CONFLICT (outcome_id, ts) DO UPDATE SET price_tenths = EXCLUDED.price_tenths`,
            [outcome.id, new Date(sample.ts), sample.priceTenths],
          );
        }
        await client.query(
          `DELETE FROM candles WHERE outcome_id = $1 AND ts < (
             SELECT ts FROM candles WHERE outcome_id = $1 ORDER BY ts DESC OFFSET 48 LIMIT 1
           )`,
          [outcome.id],
        );
      }
    }
  });
}

async function syncMarkets() {
  if (Date.now() - syncedAt < 90_000) return;
  if (syncing) return syncing;
  syncing = (async () => {
    const questions = await loadVenues();
    if (questions.length === 0) {
      syncedAt = Date.now() - 45_000;
      return;
    }
    await writeMarkets(questions);
    syncedAt = Date.now();
  })().finally(() => {
    syncing = null;
  });
  await syncing;
}

function mapOutcome(row: QueryResultRow): OutcomeView {
  return {
    id: row.id,
    questionId: row.question_id,
    name: row.name,
    shortName: row.short_name,
    priceTenths: row.price_tenths,
    color: row.color,
    badge: row.badge,
    pin: row.pin,
    imageUrl: row.image_url ?? null,
    sort: row.sort_order,
  };
}

function mapQuestion(row: QueryResultRow, outcomes: OutcomeView[]): QuestionView {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    category: row.category,
    subcategory: row.subcategory,
    kind: row.kind,
    status: row.status,
    closesAt: row.closes_at ? new Date(row.closes_at).toISOString() : null,
    volumeMicro: Number(row.volume_micro),
    rewards: row.rewards,
    frequency: row.frequency,
    featured: row.featured,
    blurb: row.blurb,
    live: row.live,
    meta: row.meta,
    imageUrl: row.image_url ?? null,
    outcomes,
  };
}

async function hydrate(rows: QueryResultRow[]): Promise<QuestionView[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const outcomes = await pool.query(
    `SELECT * FROM outcomes WHERE question_id = ANY($1::text[]) ORDER BY sort_order`,
    [ids],
  );
  const byQuestion = new Map<string, OutcomeView[]>();
  for (const row of outcomes.rows) {
    const list = byQuestion.get(row.question_id) ?? [];
    list.push(mapOutcome(row));
    byQuestion.set(row.question_id, list);
  }
  return rows.map((row) => mapQuestion(row, byQuestion.get(row.id) ?? []));
}

const CATEGORIES = new Set(["sports", "esports", "crypto", "economics", "finance"]);

export async function listQuestions(filter: BoardQuery = {}): Promise<QuestionView[]> {
  await ready();
  const where: string[] = [];
  const params: unknown[] = [];
  if (filter.category && CATEGORIES.has(filter.category)) {
    params.push(filter.category);
    where.push(`category = $${params.length}`);
  }
  if (filter.subcategory) {
    params.push(filter.subcategory.slice(0, 40));
    where.push(`subcategory = $${params.length}`);
  }
  if (filter.frequency) {
    params.push(filter.frequency);
    where.push(`frequency = $${params.length}`);
  }
  if (filter.rewards) where.push(`rewards = true`);
  if (filter.q) {
    params.push(filter.q.replace(/[%_\\]/g, "").slice(0, 80));
    where.push(`(title ILIKE '%' || $${params.length} || '%' OR subcategory ILIKE '%' || $${params.length} || '%')`);
  }
  if (filter.closing === "today") where.push(`closes_at < now() + interval '18 hours'`);
  if (filter.closing === "24h") where.push(`closes_at < now() + interval '24 hours'`);
  if (filter.closing === "week") where.push(`closes_at < now() + interval '7 days'`);
  const order =
    filter.sort === "closing"
      ? "closes_at ASC NULLS LAST"
      : filter.sort === "new"
        ? "closes_at DESC NULLS LAST"
        : "volume_micro DESC";
  try {
    const result = await pool.query(
      `SELECT * FROM questions ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY featured DESC, ${order}`,
      params,
    );
    return hydrate(result.rows);
  } catch (error) {
    rethrow(error);
  }
}

export async function getQuestion(slug: string): Promise<QuestionView | null> {
  await ready();
  try {
    const result = await pool.query(`SELECT * FROM questions WHERE slug = $1`, [slug]);
    const [question] = await hydrate(result.rows);
    return question ?? null;
  } catch (error) {
    rethrow(error);
  }
}

export async function getCandles(outcomeIds: string[]): Promise<CandlePoint[]> {
  await ready();
  if (outcomeIds.length === 0) return [];
  const result = await pool.query(
    `SELECT outcome_id, ts, price_tenths FROM candles WHERE outcome_id = ANY($1::text[]) ORDER BY ts`,
    [outcomeIds],
  );
  return result.rows.map((row) => ({
    outcomeId: row.outcome_id,
    ts: new Date(row.ts).toISOString(),
    priceTenths: row.price_tenths,
  }));
}

export async function recentFills(limit = 12): Promise<FillView[]> {
  await ready();
  const result = await pool.query(
    `SELECT f.id, f.question_id, f.outcome_id, f.side, f.price_tenths, f.notional_micro, f.created_at,
        COALESCE(NULLIF(f.taker_name, ''), a.display_name, 'trader') AS taker_name,
        COALESCE(q.title, 'Closed market') AS title
     FROM fills f
     LEFT JOIN questions q ON q.id = f.question_id
     LEFT JOIN accounts a ON a.id = f.account_id
     ORDER BY f.created_at DESC
     LIMIT $1`,
    [limit],
  );
  return result.rows.map((row) => ({
    id: row.id,
    questionId: row.question_id,
    outcomeId: row.outcome_id,
    side: row.side,
    priceTenths: row.price_tenths,
    notionalMicro: Number(row.notional_micro),
    takerName: row.taker_name ?? "book",
    createdAt: new Date(row.created_at).toISOString(),
    title: row.title,
  }));
}

export async function rankTraders(limit = 25) {
  await ready();
  const result = await pool.query(
    `SELECT name, realized, unrealized, volume, buys, sells FROM (
       SELECT a.display_name AS name,
          COALESCE((SELECT SUM(CASE WHEN f.side = 'sell' THEN f.notional_micro ELSE -f.notional_micro END) FROM fills f WHERE f.account_id = a.id), 0) AS realized,
          COALESCE((SELECT SUM(sp.shares_micro * o.price_tenths / 1000) FROM share_positions sp JOIN outcomes o ON o.id = sp.outcome_id WHERE sp.account_id = a.id), 0) AS unrealized,
          COALESCE((SELECT SUM(f.notional_micro) FROM fills f WHERE f.account_id = a.id), 0) AS volume,
          COALESCE((SELECT COUNT(*) FROM fills f WHERE f.account_id = a.id AND f.side = 'buy'), 0) AS buys,
          COALESCE((SELECT COUNT(*) FROM fills f WHERE f.account_id = a.id AND f.side = 'sell'), 0) AS sells
       FROM accounts a
       WHERE a.id <> $1
         AND (
           EXISTS (SELECT 1 FROM fills f WHERE f.account_id = a.id)
           OR EXISTS (SELECT 1 FROM share_positions sp WHERE sp.account_id = a.id AND sp.shares_micro <> 0)
         )
     ) ranked
     ORDER BY realized + unrealized DESC
     LIMIT $2`,
    [HOUSE_ID, Math.min(50, Math.max(1, limit))],
  );
  return result.rows.map((row) => ({
    name: row.name as string,
    pnlMicro: Number(row.realized) + Number(row.unrealized),
    volumeMicro: Number(row.volume),
    buys: Number(row.buys),
    sells: Number(row.sells),
  }));
}

export async function leaderboard() {
  const ranked = await rankTraders(12);
  const live = ranked.filter((row) => row.volumeMicro > 0 || row.pnlMicro !== 0);
  if (live.length > 0) return live.map(({ name, pnlMicro, volumeMicro }) => ({ name, pnlMicro, volumeMicro }));
  await ready();
  const result = await pool.query(
    `SELECT display_name, pnl_micro, volume_micro FROM leaderboard WHERE period = 'week' ORDER BY pnl_micro DESC LIMIT 12`,
  );
  return result.rows.map((row) => ({
    name: row.display_name as string,
    pnlMicro: Number(row.pnl_micro),
    volumeMicro: Number(row.volume_micro),
  }));
}

export async function listLeagues(category: string) {
  await ready();
  const result = await pool.query(
    `SELECT DISTINCT subcategory FROM questions WHERE category = $1 AND subcategory <> '' ORDER BY subcategory`,
    [category.slice(0, 40)],
  );
  return result.rows.map((row) => row.subcategory as string);
}

const TRADER_NAME = /^[\w .'-]{2,24}$/;

export async function traderProfile(name: string) {
  await ready();
  const clean = name.trim().slice(0, 24);
  if (!TRADER_NAME.test(clean)) return null;
  const account = await pool.query(
    `SELECT id, display_name FROM accounts
     WHERE lower(display_name) = lower($1) AND id <> $2
     ORDER BY (SELECT COUNT(*) FROM fills f WHERE f.account_id = accounts.id) DESC
     LIMIT 1`,
    [clean, HOUSE_ID],
  );
  const row = account.rows[0];
  if (!row) return null;
  const fills = await pool.query(
    `SELECT f.id, f.side, f.notional_micro, f.price_tenths, f.created_at,
        COALESCE(q.title, 'Closed market') AS title,
        COALESCE(q.slug, '') AS slug,
        COALESCE(o.name, '') AS outcome_name
     FROM fills f
     LEFT JOIN questions q ON q.id = f.question_id
     LEFT JOIN outcomes o ON o.id = f.outcome_id
     WHERE f.account_id = $1
     ORDER BY f.created_at`,
    [row.id],
  );
  const followers = await pool.query(`SELECT COUNT(*) AS n FROM follows WHERE lower(followed_name) = lower($1)`, [row.display_name]);
  const book = await portfolio(row.id as string);
  let realized = 0;
  const series = fills.rows.map((fill) => {
    realized += fill.side === "sell" ? Number(fill.notional_micro) : -Number(fill.notional_micro);
    return realized;
  });
  const unrealized = book.positions.reduce((sum, position) => sum + Math.floor((position.sharesMicro * position.priceTenths) / 1000), 0);
  if (series.length === 0) series.push(unrealized);
  else series.push(series[series.length - 1] + unrealized);
  return {
    id: row.id as string,
    name: row.display_name as string,
    followers: Number(followers.rows[0]?.n ?? 0),
    volumeMicro: fills.rows.reduce((sum, fill) => sum + Number(fill.notional_micro), 0),
    buys: fills.rows.filter((fill) => fill.side === "buy").length,
    sells: fills.rows.filter((fill) => fill.side === "sell").length,
    pnlMicro: series[series.length - 1] ?? 0,
    series,
    positions: book.positions,
    activity: fills.rows.map((fill) => ({
      id: fill.id as string,
      side: fill.side as string,
      title: fill.title as string,
      slug: fill.slug as string,
      outcome: fill.outcome_name as string,
      notionalMicro: Number(fill.notional_micro),
      priceTenths: fill.price_tenths as number,
      createdAt: new Date(fill.created_at).toISOString(),
    })),
  };
}

export async function isFollowing(accountId: string, name: string) {
  await ready();
  const result = await pool.query(`SELECT 1 FROM follows WHERE follower_id = $1 AND lower(followed_name) = lower($2)`, [accountId, name.slice(0, 24)]);
  return result.rows.length > 0;
}

export async function followedNames(accountId: string) {
  await ready();
  const result = await pool.query(`SELECT followed_name FROM follows WHERE follower_id = $1`, [accountId]);
  return result.rows.map((row) => row.followed_name as string);
}

export async function toggleFollow(accountId: string, name: string) {
  await ready();
  const clean = name.trim().slice(0, 24);
  if (!TRADER_NAME.test(clean)) throw new Error("Unknown trader.");
  const self = await pool.query(`SELECT display_name FROM accounts WHERE id = $1`, [accountId]);
  if (String(self.rows[0]?.display_name ?? "").toLowerCase() === clean.toLowerCase()) {
    throw new Error("You cannot follow yourself.");
  }
  const existing = await pool.query(
    `SELECT 1 FROM follows WHERE follower_id = $1 AND lower(followed_name) = lower($2)`,
    [accountId, clean],
  );
  if (existing.rows.length > 0) {
    await pool.query(`DELETE FROM follows WHERE follower_id = $1 AND lower(followed_name) = lower($2)`, [accountId, clean]);
    return false;
  }
  await pool.query(`INSERT INTO follows (follower_id, followed_name) VALUES ($1, $2)`, [accountId, clean]);
  return true;
}

export async function searchAll(q: string) {
  const questions = await listQuestions({ q });
  const needle = q.replace(/[%_\\]/g, "").slice(0, 40);
  const traders = (await leaderboard()).filter((row) => row.name.toLowerCase().includes(needle.toLowerCase()));
  return { questions: questions.slice(0, 8), traders };
}

async function withTx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  if (!remotePool) {
    const local = book();
    return local.db.transaction(async (tx) => {
      const client = {
        query(text: string, params: unknown[] = []) {
          return tx.query<QueryResultRow>(text, params as never[]).then((result) => ({ rows: result.rows }));
        },
        release() {},
      };
      return fn(client as unknown as PoolClient);
    });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    rethrow(error);
  } finally {
    client.release();
  }
}

export async function createAccount(displayName: string, tokenHash: string) {
  await ready();
  const name = displayName.trim().replace(/\s+/g, " ");
  if (!/^[A-Za-z0-9 _.']{3,20}$/.test(name)) {
    throw new Error("Use 3–20 letters or numbers.");
  }
  return withTx(async (client) => {
    const id = randomUUID();
    const address = randomAddress();
    await client.query(
      `INSERT INTO accounts (id, address, display_name, cash_micro) VALUES ($1,$2,$3,$4)`,
      [id, address, name, 1_000_000_000],
    );
    await client.query(
      `INSERT INTO sessions (token_hash, account_id, expires_at) VALUES ($1,$2, now() + interval '30 days')`,
      [tokenHash, id],
    );
    return { accountId: id, address, displayName: name, cashMicro: 1_000_000_000 } satisfies SessionView;
  });
}

export async function sessionByHash(tokenHash: string): Promise<SessionView | null> {
  await ready();
  await pool.query(`DELETE FROM sessions WHERE expires_at IS NOT NULL AND expires_at <= now()`);
  const result = await pool.query(
    `SELECT a.id, a.address, a.display_name, a.cash_micro
     FROM sessions s JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    accountId: row.id,
    address: row.address,
    displayName: row.display_name,
    cashMicro: Number(row.cash_micro),
  };
}

export async function restingOrders(questionId: string): Promise<{ outcomeId: string; side: "buy" | "sell"; price: number; remaining: number }[]> {
  await ready();
  const result = await pool.query(
    `SELECT outcome_id, side, price_tenths, remaining_micro FROM orders WHERE question_id = $1 AND status = 'open'`,
    [questionId],
  );
  return result.rows.map((row) => ({
    outcomeId: row.outcome_id as string,
    side: row.side as "buy" | "sell",
    price: row.price_tenths as number,
    remaining: Number(row.remaining_micro),
  }));
}

export async function deleteSession(tokenHash: string) {
  await ready();
  await pool.query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
}

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function randomAddress(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += ALPHABET[bytes[i]! % ALPHABET.length]!;
  return out;
}

export async function deposit(accountId: string, dollars: number) {
  await ready();
  const amount = dollarsToMicro(dollars);
  if (amount < 1_000_000 || amount > 10_000_000_000) throw new Error("Deposit between $1 and $10,000 of test USDC.");
  return withTx(async (client) => {
    const row = await client.query(`SELECT cash_micro FROM accounts WHERE id = $1 FOR UPDATE`, [accountId]);
    const cash = Number(row.rows[0]?.cash_micro ?? 0);
    if (cash + amount > 100_000_000_000) throw new Error("Paper balance stays under $100,000.");
    const next = cash + amount;
    await client.query(`UPDATE accounts SET cash_micro = $2 WHERE id = $1`, [accountId, next]);
    return next;
  });
}

export async function placeOrder(
  accountId: string,
  input: {
    outcomeId: string;
    side: "buy" | "sell";
    mode: "market" | "limit";
    amountUsd: number;
    priceCents?: number;
  },
) {
  await ready();
  if (input.side !== "buy" && input.side !== "sell") throw new Error("Choose buy or sell.");
  if (input.mode !== "market" && input.mode !== "limit") throw new Error("Choose market or limit.");
  const spend = dollarsToMicro(input.amountUsd);
  if (spend < 1_000_000 || spend > 10_000_000_000) throw new Error("Size must be between $1 and $10,000.");
  const limit = input.priceCents == null ? undefined : Math.round(input.priceCents * 10);
  if (limit != null && (limit < 1 || limit > 999)) throw new Error("Limit price must be between 0.1c and 99.9c.");

  return withTx(async (client) => {
    const found = await client.query(`SELECT question_id FROM outcomes WHERE id = $1`, [input.outcomeId]);
    const questionId = found.rows[0]?.question_id as string | undefined;
    if (!questionId) throw new Error("Unknown market.");
    const openCount = await client.query(`SELECT count(*)::int AS n FROM orders WHERE account_id = $1 AND status = 'open'`, [accountId]);
    await client.query(`SELECT id FROM accounts WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`, [[accountId, HOUSE_ID]]);
    const outcomes = await client.query(`SELECT * FROM outcomes WHERE question_id = $1 ORDER BY sort_order FOR UPDATE`, [questionId]);
    const shares = await client.query(
      `SELECT account_id, outcome_id, shares_micro, cost_micro FROM share_positions WHERE outcome_id = ANY($1::text[]) AND account_id = ANY($2::uuid[])`,
      [outcomes.rows.map((row) => row.id), [accountId, HOUSE_ID]],
    );
    const openOrders = await client.query(
      `SELECT * FROM orders WHERE question_id = $1 AND status = 'open' FOR UPDATE`,
      [questionId],
    );
    const cashRows = await client.query(`SELECT id, cash_micro, display_name FROM accounts WHERE id = ANY($1::uuid[])`, [[accountId, HOUSE_ID]]);
    const cash = new Map(cashRows.rows.map((row) => [row.id as string, Number(row.cash_micro)]));
    const name = cashRows.rows.find((row) => row.id === accountId)?.display_name ?? "trader";

    const shareOf = (account: string, outcome: string) =>
      Number(shares.rows.find((row) => row.account_id === account && row.outcome_id === outcome)?.shares_micro ?? 0);
    const costOf = (outcome: string) =>
      Number(shares.rows.find((row) => row.account_id === accountId && row.outcome_id === outcome)?.cost_micro ?? 0);

    const book: Book = {
      houseCash: cash.get(HOUSE_ID) ?? 0,
      userCash: cash.get(accountId) ?? 0,
      outcomes: outcomes.rows.map((row) => ({
        id: row.id as string,
        price: row.price_tenths as number,
        houseShares: shareOf(HOUSE_ID, row.id),
        userShares: shareOf(accountId, row.id),
      })),
      orders: openOrders.rows
        .filter((row) => row.account_id !== accountId)
        .map((row) => ({
          id: row.id as string,
          accountId: row.account_id as string,
          outcomeId: row.outcome_id as string,
          side: row.side as "buy" | "sell",
          price: row.price_tenths as number,
          remaining: Number(row.remaining_micro),
          reserved: Number(row.reserved_micro),
        })),
    };

    const makerIds = [...new Set(openOrders.rows.map((row) => row.account_id as string).filter((id) => id !== accountId && id !== HOUSE_ID))];
    if (makerIds.length) {
      await client.query(`SELECT id FROM accounts WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`, [makerIds]);
    }
    const orderId = randomUUID();
    const result = execute(book, {
      outcomeId: input.outcomeId,
      side: input.side,
      mode: input.mode,
      spendMicro: spend,
      sharesMicro: input.side === "sell" ? Math.floor((spend * 1000) / Math.max(1, (limit ?? outcomes.rows.find((row) => row.id === input.outcomeId)?.price_tenths ?? 500) - 10)) : undefined,
      limitPrice: limit,
      orderId,
    });

    const tradedOutcome = result.book.outcomes.find((outcome) => outcome.id === input.outcomeId);
    for (const outcome of result.book.outcomes) {
      await client.query(`UPDATE outcomes SET price_tenths = $2 WHERE id = $1`, [outcome.id, outcome.price]);
      await upsertShares(client, HOUSE_ID, outcome.id, outcome.houseShares, 0);
    }
    if (tradedOutcome) {
      await client.query(
        `INSERT INTO candles (outcome_id, ts, price_tenths) VALUES ($1, date_trunc('minute', now()), $2)
         ON CONFLICT (outcome_id, ts) DO UPDATE SET price_tenths = EXCLUDED.price_tenths`,
        [tradedOutcome.id, tradedOutcome.price],
      );
      await client.query(
        `DELETE FROM candles WHERE outcome_id = $1 AND ts < (
           SELECT ts FROM candles WHERE outcome_id = $1 ORDER BY ts DESC OFFSET 48 LIMIT 1
         )`,
        [tradedOutcome.id],
      );
    }

    const traded = result.book.outcomes.find((outcome) => outcome.id === input.outcomeId) as Snap;
    const prevShares = shareOf(accountId, input.outcomeId);
    const prevCost = costOf(input.outcomeId);
    let nextCost = prevCost;
    if (input.side === "buy") nextCost = prevCost + result.cash;
    else if (prevShares > 0) nextCost = Math.round((prevCost / prevShares) * traded.userShares);
    await upsertShares(client, accountId, input.outcomeId, traded.userShares, nextCost);

    await client.query(`UPDATE accounts SET cash_micro = $2 WHERE id = $1`, [accountId, result.book.userCash]);
    await client.query(`UPDATE accounts SET cash_micro = $2 WHERE id = $1`, [HOUSE_ID, result.book.houseCash]);
    await client.query(`UPDATE questions SET volume_micro = volume_micro + $2 WHERE id = $1`, [questionId, result.cash]);

    for (const update of result.orderUpdates) {
      await client.query(
        `UPDATE orders SET remaining_micro = $2, reserved_micro = $3, status = $4 WHERE id = $1`,
        [update.id, update.remaining, update.reserved, update.status],
      );
    }
    if (result.newOrder) {
      if (openCount.rows[0].n >= 12) throw new Error("Cancel an open order before resting another. Limit is 12.");
      const order: Resting = result.newOrder;
      await client.query(
        `INSERT INTO orders (id, account_id, question_id, outcome_id, side, price_tenths, qty_micro, remaining_micro, reserved_micro, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'open')`,
        [order.id, accountId, questionId, order.outcomeId, order.side, order.price, order.remaining, order.remaining, order.reserved],
      );
    }
    for (const fill of result.fills) {
      if (fill.makerAccountId && input.side === "buy") {
        await client.query(`UPDATE accounts SET cash_micro = cash_micro + $2 WHERE id = $1`, [fill.makerAccountId, fill.cost]);
      }
      if (fill.makerAccountId && input.side === "sell") {
        const held = await client.query(
          `SELECT shares_micro, cost_micro FROM share_positions WHERE account_id = $1 AND outcome_id = $2`,
          [fill.makerAccountId, fill.outcomeId],
        );
        const shares = Number(held.rows[0]?.shares_micro ?? 0) + fill.shares;
        const cost = Number(held.rows[0]?.cost_micro ?? 0) + fill.cost;
        await upsertShares(client, fill.makerAccountId, fill.outcomeId, shares, cost);
      }
      await client.query(
        `INSERT INTO fills (id, account_id, question_id, outcome_id, side, price_tenths, shares_micro, notional_micro, taker_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [randomUUID(), accountId, questionId, fill.outcomeId, input.side, fill.price, fill.shares, fill.cost, name],
      );
    }
    await client.query(
      `DELETE FROM fills WHERE id IN (
         SELECT id FROM fills WHERE question_id = $1 ORDER BY created_at DESC OFFSET 80
       )`,
      [questionId],
    );
    await client.query(
      `DELETE FROM orders WHERE account_id = $1 AND status <> 'open' AND created_at < now() - interval '1 day'`,
      [accountId],
    );

    const outcomeName = outcomes.rows.find((row) => row.id === input.outcomeId)?.name ?? "outcome";
    return {
      sharesMicro: result.shares,
      cashMicro: result.cash,
      avgPrice: result.avgPrice,
      side: input.side,
      outcomeName,
      rested: Boolean(result.newOrder) && result.fills.length === 0,
      cashBalance: result.book.userCash,
    };
  });
}

async function upsertShares(client: PoolClient, accountId: string, outcomeId: string, shares: number, cost: number) {
  await client.query(
    `INSERT INTO share_positions (account_id, outcome_id, shares_micro, cost_micro)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (account_id, outcome_id) DO UPDATE SET shares_micro = EXCLUDED.shares_micro, cost_micro = EXCLUDED.cost_micro`,
    [accountId, outcomeId, Math.max(0, Math.round(shares)), Math.max(0, Math.round(cost))],
  );
}

export async function cancelOrder(accountId: string, orderId: string) {
  await ready();
  return withTx(async (client) => {
    const result = await client.query(
      `SELECT * FROM orders WHERE id = $1 AND account_id = $2 AND status = 'open' FOR UPDATE`,
      [orderId, accountId],
    );
    const order = result.rows[0];
    if (!order) throw new Error("That order is no longer open.");
    if (order.side === "buy") {
      await client.query(`UPDATE accounts SET cash_micro = cash_micro + $2 WHERE id = $1`, [accountId, Number(order.reserved_micro)]);
    } else {
      await client.query(
        `UPDATE share_positions SET shares_micro = shares_micro + $3 WHERE account_id = $1 AND outcome_id = $2`,
        [accountId, order.outcome_id, Number(order.remaining_micro)],
      );
    }
    await client.query(`UPDATE orders SET status = 'canceled', remaining_micro = 0 WHERE id = $1`, [orderId]);
  });
}

export type LegPick = { outcomeId: string; side: "yes" | "no" };

export function picksFromBody(body: { legs?: unknown; outcomeIds?: unknown }): LegPick[] {
  if (Array.isArray(body.legs)) {
    return body.legs.slice(0, 5).flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const outcomeId = String((item as { outcomeId?: unknown }).outcomeId ?? "").slice(0, 80);
      if (!outcomeId) return [];
      const side: "yes" | "no" = (item as { side?: unknown }).side === "no" ? "no" : "yes";
      return [{ outcomeId, side }];
    });
  }
  if (Array.isArray(body.outcomeIds)) {
    return body.outcomeIds
      .map((id) => String(id).slice(0, 80))
      .filter(Boolean)
      .slice(0, 5)
      .map((outcomeId) => ({ outcomeId, side: "yes" as const }));
  }
  return [];
}

async function legsFromIds(picks: LegPick[]): Promise<QuoteLeg[]> {
  const ids = picks.map((pick) => pick.outcomeId);
  const result = await pool.query(
    `SELECT o.*, q.title, q.id AS question_id, q.meta FROM outcomes o JOIN questions q ON q.id = o.question_id WHERE o.id = ANY($1::text[])`,
    [ids],
  );
  const byId = new Map(result.rows.map((row) => [row.id as string, row]));
  const legs = picks.map((pick) => {
    const row = byId.get(pick.outcomeId);
    if (!row) throw new Error("Unknown leg.");
    const keys = Array.isArray(row.meta?.exclusionKeys) ? (row.meta.exclusionKeys as string[]) : [String(row.question_id)];
    const side: "yes" | "no" = pick.side === "no" ? "no" : "yes";
    return {
      questionId: row.question_id as string,
      outcomeId: row.id as string,
      priceTenths: row.price_tenths as number,
      title: row.title as string,
      name: side === "no" ? `No ${row.name}` : (row.name as string),
      color: row.color as string,
      badge: row.badge as string,
      side,
      exclusionKeys: keys,
    };
  });
  for (let i = 0; i < legs.length; i++) {
    for (let j = i + 1; j < legs.length; j++) {
      if (exclusionOverlap(legs[i].exclusionKeys, legs[j].exclusionKeys)) {
        throw new Error("Those legs cannot share a parlay.");
      }
    }
  }
  return legs.map((leg) => {
    const { exclusionKeys, ...rest } = leg;
    void exclusionKeys;
    return rest;
  });
}

export async function previewCombo(picks: LegPick[], stakeUsd: number) {
  await ready();
  const legs = await legsFromIds(picks);
  const stake = dollarsToMicro(stakeUsd);
  return { ...quoteCombo(legs, stake), legs, stakeMicro: stake };
}

export async function acceptCombo(accountId: string, picks: LegPick[], stakeUsd: number, maker: string) {
  await ready();
  const stake = dollarsToMicro(stakeUsd);
  return withTx(async (client) => {
    const legs = await legsFromIds(picks);
    const quoted = quoteCombo(legs, stake);
    const pick = quoted.quotes.find((quote) => quote.maker === maker) ?? quoted.quotes[0];
    const fee = takerFee(stake);
    const locked = await client.query(
      `SELECT id, cash_micro FROM accounts WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
      [[accountId, HOUSE_ID].sort()],
    );
    const cash = Number(locked.rows.find((row) => row.id === accountId)?.cash_micro ?? 0);
    const houseCash = Number(locked.rows.find((row) => row.id === HOUSE_ID)?.cash_micro ?? 0);
    if (cash < stake + fee) throw new Error("Not enough cash. Deposit test USDC to place this combo.");
    const houseNext = houseCash + stake + fee - pick.payoutMicro;
    if (houseNext < 0) throw new Error("Makers cannot cover this payout.");
    await client.query(`UPDATE accounts SET cash_micro = $2 WHERE id = $1`, [accountId, cash - stake - fee]);
    await client.query(`UPDATE accounts SET cash_micro = $2 WHERE id = $1`, [HOUSE_ID, houseNext]);
    const id = randomUUID();
    await client.query(
      `INSERT INTO combo_positions (id, account_id, stake_micro, payout_micro, fee_micro, multiplier, status, legs, maker_name)
       VALUES ($1,$2,$3,$4,$5,$6,'open',$7::jsonb,$8)`,
      [id, accountId, stake, pick.payoutMicro, fee, pick.multiplier, JSON.stringify(legs), pick.maker],
    );
    return { id, payoutMicro: pick.payoutMicro, feeMicro: fee, multiplier: pick.multiplier, maker: pick.maker };
  });
}

export async function cashOut(accountId: string, comboId: string) {
  await ready();
  return withTx(async (client) => {
    const result = await client.query(
      `SELECT * FROM combo_positions WHERE id = $1 AND account_id = $2 AND status = 'open' FOR UPDATE`,
      [comboId, accountId],
    );
    const row = result.rows[0];
    if (!row) throw new Error("That combo is already closed.");
    const legs = row.legs as QuoteLeg[];
    const fresh = await legsFromIds(legs.map((leg) => ({ outcomeId: leg.outcomeId, side: leg.side === "no" ? "no" : "yes" })));
    const probability = fresh.reduce((acc, leg) => acc * (legTenths(leg) / 1000), 1);
    const payout = Number(row.payout_micro);
    const bid = Math.min(payout, cashoutBid(payout, probability));
    if (bid <= 0) throw new Error("No bid on this combo.");
    await client.query(`SELECT id FROM accounts WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`, [[accountId, HOUSE_ID].sort()]);
    await client.query(`UPDATE accounts SET cash_micro = cash_micro + $2 WHERE id = $1`, [HOUSE_ID, payout - bid]);
    await client.query(`UPDATE accounts SET cash_micro = cash_micro + $2 WHERE id = $1`, [accountId, bid]);
    await client.query(`UPDATE combo_positions SET status = 'cashed_out' WHERE id = $1`, [comboId]);
    return { bidMicro: bid };
  });
}

export async function portfolio(accountId: string): Promise<{
  positions: PositionView[];
  orders: OrderView[];
  combos: ComboView[];
}> {
  await ready();
  const positions = await pool.query(
    `SELECT s.*, o.name, o.price_tenths, q.id AS question_id, q.slug, q.title
     FROM share_positions s
     JOIN outcomes o ON o.id = s.outcome_id
     JOIN questions q ON q.id = o.question_id
     WHERE s.account_id = $1 AND s.shares_micro > 0`,
    [accountId],
  );
  const orders = await pool.query(
    `SELECT r.*, q.title, o.name FROM orders r
     JOIN questions q ON q.id = r.question_id
     JOIN outcomes o ON o.id = r.outcome_id
     WHERE r.account_id = $1 AND r.status = 'open' ORDER BY r.created_at DESC`,
    [accountId],
  );
  const combos = await pool.query(
    `SELECT * FROM combo_positions WHERE account_id = $1 ORDER BY created_at DESC LIMIT 30`,
    [accountId],
  );
  return {
    positions: positions.rows.map((row) => ({
      outcomeId: row.outcome_id,
      questionId: row.question_id,
      questionSlug: row.slug,
      title: row.title,
      name: row.name,
      sharesMicro: Number(row.shares_micro),
      costMicro: Number(row.cost_micro),
      priceTenths: row.price_tenths,
    })),
    orders: orders.rows.map((row) => ({
      id: row.id,
      questionId: row.question_id,
      title: row.title,
      outcomeId: row.outcome_id,
      name: row.name,
      side: row.side,
      priceTenths: row.price_tenths,
      remainingMicro: Number(row.remaining_micro),
      reservedMicro: Number(row.reserved_micro),
    })),
    combos: combos.rows.map((row) => ({
      id: row.id,
      stakeMicro: Number(row.stake_micro),
      payoutMicro: Number(row.payout_micro),
      feeMicro: Number(row.fee_micro),
      multiplier: Number(row.multiplier),
      status: row.status,
      makerName: row.maker_name,
      createdAt: new Date(row.created_at).toISOString(),
      legs: row.legs,
    })),
  };
}

export async function listTouches() {
  await ready();
  const result = await pool.query(
    `SELECT o.id AS outcome_id, o.question_id, o.price_tenths
     FROM outcomes o
     ORDER BY o.question_id
     LIMIT 40`,
  );
  return result.rows;
}
