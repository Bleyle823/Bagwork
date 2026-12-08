import { existsSync, mkdirSync, readFileSync } from "fs";
import { join } from "path";
import { randomUUID } from "crypto";
import { PGlite } from "@electric-sql/pglite";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { chainStatus, looksLikeSolanaAddress } from "./chain-status";

async function loadChain() {
  return import("./chain");
}
import { HOUSE_ADDRESS, HOUSE_ID } from "./catalog";
import type { RemoteQuestion } from "@bagwork/venues";
import { teamCrest } from "./logos";
import { dollarsToMicro } from "./money";
import {
  cashoutBid,
  comboWindowOpen,
  exclusionOverlap,
  legTenths,
  quoteCombo,
  settleKind,
  takerFee,
  twoSided,
  type QuoteLeg,
} from "@bagwork/engine";
import type {
  BoardQuery,
  CandlePoint,
  ComboView,
  FillView,
  OrderView,
  OutcomeView,
  PositionView,
  QuestionView,
  QuoteRequestView,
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
  const hosted = host.endsWith(".supabase.com") || host.endsWith(".pooler.supabase.com");
  const ssl = !local && mode !== "disable" ? { rejectUnauthorized: !hosted } : undefined;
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
if (remotePool) {
  remotePool.on("error", (error) => {
    console.error("bagwork pg", error instanceof Error ? error.message : "error");
  });
}
let filePool: Pool | null = null;
type BootStore = { pending: Promise<void> | null; done: boolean };
const bootStore = (globalThis as typeof globalThis & { __bagworkBoot?: BootStore }).__bagworkBoot ?? {
  pending: null,
  done: false,
};
if (!(globalThis as typeof globalThis & { __bagworkBoot?: BootStore }).__bagworkBoot) {
  (globalThis as typeof globalThis & { __bagworkBoot?: BootStore }).__bagworkBoot = bootStore;
}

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

let rfqReady = false;

function migrationDir() {
  const dirs = [
    join(process.cwd(), "migrations"),
    join(process.cwd(), "apps/web/migrations"),
    join(process.cwd(), "../../migrations"),
  ];
  const dir = dirs.find((path) => existsSync(join(path, "001_init.sql")));
  if (!dir) throw new Error("migrations/001_init.sql is missing");
  return dir;
}

async function applySqlFile(client: PoolClient | Pool, name: string) {
  const path = join(migrationDir(), name);
  if (!existsSync(path)) return;
  for (const statement of splitSql(readFileSync(path, "utf8"))) {
    await client.query(statement);
  }
}

async function bootstrap() {
  if (remotePool) {
    try {
      await pool.query(`SELECT 1 FROM questions LIMIT 1`);
      const client = await pool.connect();
      try {
        await ensureHouse(client);
      } finally {
        client.release();
      }
      await ensureAccountIdentities();
      rfqReady = true;
      indexerReady = true;
      bootStore.done = true;
      return;
    } catch {
      /* empty remote — run SQL migrations below */
    }
  }
  const client = await pool.connect();
  try {
    await applySqlFile(client, "001_init.sql");
    await applySqlFile(client, "002_rfq.sql");
    await applySqlFile(client, "003_indexer.sql");
    await applySqlFile(client, "004_maker.sql");
    await applySqlFile(client, "005_account_identities.sql");
    await applySqlFile(client, "006_substreams_chain.sql");
    await applySqlFile(client, "008_account_chain.sql");
    await applySqlFile(client, "007_drop_goldsky_schema.sql");
    await ensureHouse(client);
    rfqReady = true;
    indexerReady = true;
    identitiesReady = true;
    bootStore.done = true;
  } finally {
    client.release();
  }
}

async function ensureRfq() {
  if (rfqReady) return;
  try {
    await pool.query(`SELECT 1 FROM quote_requests LIMIT 0`);
    rfqReady = true;
  } catch {
    const client = await pool.connect();
    try {
      await applySqlFile(client, "002_rfq.sql");
      await applySqlFile(client, "004_maker.sql");
      rfqReady = true;
    } finally {
      client.release();
    }
  }
}

let indexerReady = false;

let identitiesReady = false;

let chainAccountReady = false;

async function ensureAccountChain() {
  if (chainAccountReady) return;
  try {
    await pool.query(`SELECT 1 FROM account_chain_locks LIMIT 0`);
    chainAccountReady = true;
  } catch {
    const client = await pool.connect();
    try {
      await applySqlFile(client, "008_account_chain.sql");
      chainAccountReady = true;
    } finally {
      client.release();
    }
  }
}

async function ensureAccountIdentities() {
  if (identitiesReady) return;
  try {
    await pool.query(`SELECT 1 FROM account_identities LIMIT 0`);
    identitiesReady = true;
  } catch {
    const client = await pool.connect();
    try {
      await applySqlFile(client, "005_account_identities.sql");
      identitiesReady = true;
    } finally {
      client.release();
    }
  }
}

async function ensureIndexer() {
  if (indexerReady) return;
  try {
    await pool.query(`SELECT 1 FROM book_snapshots LIMIT 0`);
    indexerReady = true;
  } catch {
    const client = await pool.connect();
    try {
      await applySqlFile(client, "003_indexer.sql");
      await applySqlFile(client, "004_maker.sql");
      await applySqlFile(client, "006_substreams_chain.sql");
      await applySqlFile(client, "007_drop_goldsky_schema.sql");
      indexerReady = true;
    } finally {
      client.release();
    }
  }
}

export async function ready() {
  if (bootStore.done) {
    await ensureRfq();
    await ensureIndexer();
    await ensureAccountIdentities();
    await ensureAccountChain();
    return;
  }
  const local = remotePool ? null : book();
  if (local) {
    if (!local.ready) {
      local.ready = bootstrap().catch((error) => {
        local.ready = null;
        throw error;
      });
    }
    await local.ready;
  } else {
    if (!bootStore.pending) {
      bootStore.pending = bootstrap().catch((error) => {
        bootStore.pending = null;
        throw error;
      });
    }
    await bootStore.pending;
  }
  await ensureRfq();
  await ensureIndexer();
  await ensureAccountChain();
}

async function ensureHouse(client: PoolClient) {
  await run(client, `INSERT INTO accounts (id, address, display_name, cash_micro) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING`, [
    HOUSE_ID,
    HOUSE_ADDRESS,
    "Bagwork book",
    50_000_000_000_000,
  ]);
}



async function writeQuestion(client: PoolClient, question: RemoteQuestion) {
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
      JSON.stringify({
        exclusionKeys: question.exclusionKeys ?? [`fam:${question.source}:${question.externalId}`, question.id],
        venues: Object.fromEntries(
          question.outcomes.map((outcome) => [
            outcome.id,
            {
              venue: question.source,
              marketTicker: outcome.marketTicker || question.externalId,
              tokenId: outcome.tokenId ?? null,
              seriesTicker: outcome.seriesTicker ?? null,
              bids: outcome.book?.bids ?? [],
              asks: outcome.book?.asks ?? [],
            },
          ]),
        ),
      }),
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
    if (outcome.book) {
      await client.query(
        `INSERT INTO book_snapshots (outcome_id, venue, token_id, captured_at, bids, asks, mid_tenths)
         VALUES ($1,$2,$3,now(),$4::jsonb,$5::jsonb,$6)
         ON CONFLICT (outcome_id) DO UPDATE SET
           captured_at = now(),
           bids = EXCLUDED.bids,
           asks = EXCLUDED.asks,
           mid_tenths = EXCLUDED.mid_tenths,
           token_id = COALESCE(EXCLUDED.token_id, book_snapshots.token_id)`,
        [
          outcome.id,
          question.source,
          outcome.tokenId ?? outcome.marketTicker ?? null,
          JSON.stringify(outcome.book.bids),
          JSON.stringify(outcome.book.asks),
          outcome.priceTenths,
        ],
      );
    }
  }
}

async function writeMarkets(questions: RemoteQuestion[]) {
  let client = await pool.connect();
  const reconnect = async () => {
    try {
      client.release();
    } catch {
      /* already dropped */
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    client = await pool.connect();
  };
  try {
    await ensureHouse(client);
    await client.query(`UPDATE questions SET featured = false WHERE featured = true`);
    let written = 0;
    for (const question of questions) {
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          await writeQuestion(client, question);
          written += 1;
          if (written === 1 || written % 10 === 0) console.log(`bagwork seed ${written}/${questions.length}`);
          break;
        } catch (error) {
          if (attempt === 4) {
            console.error("bagwork seed", question.id, error instanceof Error ? error.message : "error");
            break;
          }
          await reconnect();
        }
      }
    }
    console.log(`bagwork seed wrote ${written}/${questions.length}`);
    const ids = questions.map((question) => question.id);
    await client.query(
      `DELETE FROM questions q
       WHERE (q.source IS NULL OR q.source = 'catalog' OR q.source IN ('polymarket', 'kalshi'))
         AND NOT (q.id = ANY($2::text[]))
         AND NOT EXISTS (
           SELECT 1 FROM share_positions s
           JOIN outcomes o ON o.id = s.outcome_id
           WHERE o.question_id = q.id AND s.account_id <> $1 AND s.shares_micro > 0
         )
         AND NOT EXISTS (
           SELECT 1 FROM orders r WHERE r.question_id = q.id AND r.status = 'open'
         )`,
      [HOUSE_ID, ids],
    );
  } finally {
    client.release();
  }
}

export async function seedVenues() {
  await ready();
  const { loadVenues } = await import("@bagwork/venues");
  const questions = await loadVenues();
  if (questions.length) await writeMarkets(questions);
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
    imageUrl: teamCrest(row.name) ?? row.image_url ?? null,
    sort: row.sort_order,
  };
}

function mapQuestion(row: QueryResultRow, outcomes: OutcomeView[]): QuestionView {
  const source = row.source === "kalshi" ? "kalshi" : "polymarket";
  const fromKeys = Array.isArray(row.exclusion_keys) ? (row.exclusion_keys as unknown[]).map(String) : [];
  const fromMeta = Array.isArray(row.meta?.exclusionKeys) ? (row.meta.exclusionKeys as string[]).map(String) : [];
  const stored = fromKeys.length ? fromKeys : fromMeta;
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
    source,
    exclusionKeys: stored.length ? stored : [row.id, `fam:${source}:${row.external_id || row.id}`],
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
const LIST_TTL_MS = 15_000;
const listMemo = new Map<string, { at: number; value: Promise<QuestionView[]> }>();

export async function listQuestions(filter: BoardQuery = {}): Promise<QuestionView[]> {
  const key = JSON.stringify(filter);
  const hit = listMemo.get(key);
  if (hit && Date.now() - hit.at < LIST_TTL_MS) return hit.value;
  const value = listQuestionsFresh(filter).catch((error) => {
    listMemo.delete(key);
    throw error;
  });
  listMemo.set(key, { at: Date.now(), value });
  return value;
}

async function listQuestionsFresh(filter: BoardQuery = {}): Promise<QuestionView[]> {
  await ready();
  const where: string[] = ["status IN ('open', 'live')", "closes_at IS NOT NULL", "closes_at > now()"];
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
  if (filter.venue === "kalshi" || filter.venue === "polymarket") {
    params.push(filter.venue);
    where.push(`source = $${params.length}`);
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
      `SELECT id, slug, title, category, subcategory, kind, status, closes_at, volume_micro, rewards, frequency, featured, blurb, image_url, source, external_id, meta->'exclusionKeys' AS exclusion_keys
       FROM questions ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY featured DESC, ${order}
       LIMIT 200`,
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

const CANDLE_WINDOWS: Record<string, string | null> = {
  "1h": "1 hour",
  "6h": "6 hours",
  "1d": "1 day",
  "1w": "7 days",
  all: null,
  max: null,
};

export async function getCandles(outcomeIds: string[], range = "1d"): Promise<CandlePoint[]> {
  await ready();
  if (outcomeIds.length === 0) return [];
  const window = range in CANDLE_WINDOWS ? CANDLE_WINDOWS[range] : "1 day";
  const result = window
    ? await pool.query(
        `SELECT outcome_id, ts, price_tenths FROM candles
         WHERE outcome_id = ANY($1::text[]) AND ts >= now() - $2::interval
         ORDER BY ts`,
        [outcomeIds, window],
      )
    : await pool.query(
        `SELECT outcome_id, ts, price_tenths FROM (
           SELECT outcome_id, ts, price_tenths,
             row_number() OVER (PARTITION BY outcome_id ORDER BY ts DESC) AS n
           FROM candles WHERE outcome_id = ANY($1::text[])
         ) ranked WHERE n <= 1500
         ORDER BY ts`,
        [outcomeIds],
      );
  return result.rows.map((row) => ({
    outcomeId: row.outcome_id,
    ts: new Date(row.ts).toISOString(),
    priceTenths: row.price_tenths,
  }));
}

export async function getBookSnapshots(outcomeIds: string[]) {
  await ready();
  if (outcomeIds.length === 0) return {};
  try {
    const result = await pool.query(
      `SELECT outcome_id, bids, asks, mid_tenths FROM book_snapshots WHERE outcome_id = ANY($1::text[])`,
      [outcomeIds],
    );
    return Object.fromEntries(
      result.rows.map((row) => [
        row.outcome_id as string,
        {
          bids: (row.bids ?? []) as { price: number; qty: number }[],
          asks: (row.asks ?? []) as { price: number; qty: number }[],
          mid: row.mid_tenths as number | null,
        },
      ]),
    ) as Record<string, { bids: { price: number; qty: number }[]; asks: { price: number; qty: number }[]; mid: number | null }>;
  } catch {
    return {};
  }
}

export async function watchMarket(slug: string) {
  await ready();
  try {
    await pool.query(
      `INSERT INTO indexer_cursors (name, value, updated_at) VALUES ($1,$2,now())
       ON CONFLICT (name) DO UPDATE SET updated_at = now()`,
      [`watch:${slug.slice(0, 80)}`, slug.slice(0, 80)],
    );
  } catch {
    /* schema not applied yet */
  }
}

export async function getVenueTape(outcomeIds: string[], limit = 24) {
  await ready();
  if (outcomeIds.length === 0) return [];
  try {
    const result = await pool.query(
      `SELECT id, outcome_id, venue, side, price_tenths, size_micro, ts
       FROM venue_trades WHERE outcome_id = ANY($1::text[])
       ORDER BY ts DESC LIMIT $2`,
      [outcomeIds, limit],
    );
    return result.rows.map((row) => ({
      id: row.id as string,
      outcomeId: row.outcome_id as string,
      takerName: row.venue as string,
      side: (row.side as string) || "buy",
      notionalMicro: Number(row.size_micro),
      priceTenths: row.price_tenths as number,
      createdAt: new Date(row.ts).toISOString(),
    }));
  } catch {
    return [];
  }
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
  const cap = Math.min(50, Math.max(1, limit));
  try {
    const result = await pool.query(
      `SELECT display_name AS name, pnl_micro, volume_micro, buys, sells
       FROM trader_stats
       WHERE volume_micro > 0 OR pnl_micro <> 0
       ORDER BY pnl_micro DESC
       LIMIT $1`,
      [cap],
    );
    if (result.rows.length > 0) {
      return result.rows.map((row) => ({
        name: row.name as string,
        pnlMicro: Number(row.pnl_micro),
        volumeMicro: Number(row.volume_micro),
        buys: Number(row.buys),
        sells: Number(row.sells),
      }));
    }
  } catch {
    /* view not applied yet */
  }
  return [];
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
    openStakeMicro:
      book.positions.reduce((sum, position) => sum + position.costMicro, 0) +
      book.combos.filter((combo) => combo.status === "open" || combo.status === "executed").reduce((sum, combo) => sum + combo.stakeMicro, 0),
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

export type AccountIdentityInput = {
  provider: "wallet" | "google" | "email";
  subject: string;
  email?: string | null;
};

async function upsertAccountIdentities(client: PoolClient, accountId: string, identities: AccountIdentityInput[]) {
  for (const item of identities) {
    const subject = item.subject.trim().slice(0, 200);
    if (!subject) continue;
    const email = item.email?.trim().slice(0, 200) ?? null;
    await client.query(
      `INSERT INTO account_identities (id, account_id, provider, subject, email)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (provider, subject) DO UPDATE SET account_id = EXCLUDED.account_id, email = COALESCE(EXCLUDED.email, account_identities.email)`,
      [randomUUID(), accountId, item.provider, subject, email],
    );
  }
}

export async function createAccount(
  displayName: string,
  tokenHash: string,
  options: { address?: string; identities?: AccountIdentityInput[] } = {},
) {
  await ready();
  const name = displayName.trim().replace(/\s+/g, " ");
  if (!/^[A-Za-z0-9 _.']{3,20}$/.test(name)) {
    throw new Error("Use 3–20 letters or numbers.");
  }
  const address = options.address?.trim() || (chainStatus().ready ? "" : randomAddress());
  if (!address) throw new Error("Sign in with a Solana wallet.");
  const identities = options.identities ?? [];
  return withTx(async (client) => {
    const existing = await client.query(`SELECT id, address, display_name, cash_micro FROM accounts WHERE address = $1`, [address]);
    let id = existing.rows[0]?.id as string | undefined;
    if (!id) {
      id = randomUUID();
      await client.query(
        `INSERT INTO accounts (id, address, display_name, cash_micro) VALUES ($1,$2,$3,0)
         ON CONFLICT (address) DO UPDATE SET display_name = EXCLUDED.display_name`,
        [id, address, name],
      );
    } else {
      await client.query(`UPDATE accounts SET display_name = $2 WHERE id = $1`, [id, name]);
    }
    const row = await client.query(`SELECT id, address, display_name, cash_micro FROM accounts WHERE address = $1`, [address]);
    const account = row.rows[0];
    const identityRows: AccountIdentityInput[] =
      identities.length > 0
        ? identities
        : [{ provider: "wallet", subject: account.address as string }];
    await upsertAccountIdentities(client, account.id as string, identityRows);
    await client.query(
      `INSERT INTO sessions (token_hash, account_id, expires_at) VALUES ($1,$2, now() + interval '30 days')`,
      [tokenHash, account.id],
    );
    const email = await identityEmail(client, account.id as string);
    return {
      accountId: account.id as string,
      address: account.address as string,
      displayName: account.display_name as string,
      cashMicro: Number(account.cash_micro),
      email,
    } satisfies SessionView;
  });
}

async function identityEmail(client: { query: (text: string, params?: unknown[]) => Promise<{ rows: QueryResultRow[] }> }, accountId: string) {
  const found = await client.query(
    `SELECT email FROM account_identities WHERE account_id = $1 AND email IS NOT NULL AND email <> '' ORDER BY created_at DESC LIMIT 1`,
    [accountId],
  );
  const value = found.rows[0]?.email;
  return typeof value === "string" && value.trim() ? value.trim() : null;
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
  const address = String(row.address);
  const cashMicro = Number(row.cash_micro);
  const email = await identityEmail(pool, row.id as string);
  return {
    accountId: row.id,
    address,
    displayName: row.display_name,
    cashMicro,
    email,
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

export async function syncAccountVault(accountId: string) {
  if (!chainStatus().ready) return null;
  const account = await pool.query(`SELECT address FROM accounts WHERE id = $1`, [accountId]);
  const address = String(account.rows[0]?.address ?? "");
  if (!looksLikeSolanaAddress(address)) return null;
  const { readVault } = await loadChain();
  const vault = await readVault(address);
  if (!vault) return null;
  await pool.query(`UPDATE accounts SET cash_micro = $2 WHERE id = $1`, [accountId, vault.free]);
  return vault;
}

export async function deposit(accountId: string, dollars: number, opts: { topUp?: boolean } = {}) {
  await ready();
  const account = await pool.query(`SELECT id, address FROM accounts WHERE id = $1`, [accountId]);
  const address = String(account.rows[0]?.address ?? "");
  const chain = chainStatus();
  if (chain.ready && opts.topUp) {
    const { faucetTopUpForOwner } = await loadChain();
    const result = await faucetTopUpForOwner(address);
    if (result.amountMicro < 1) {
      const vault = ("vault" in result ? result.vault : null) ?? (await syncAccountVault(accountId));
      return { cashMicro: vault?.free ?? 0, skipped: true };
    }
    if ("transaction" in result && result.transaction) {
      return { cashMicro: 0, transaction: result.transaction, cluster: chain.cluster, needsSignature: true };
    }
    if ("signature" in result && result.signature) {
      return confirmChainTx(accountId, result.signature);
    }
    throw new Error("Sign the faucet in your wallet.");
  }
  const amount = dollarsToMicro(dollars);
  if (amount < 1_000_000 || amount > 10_000_000_000) throw new Error("Deposit between $1 and $10,000 of test USDC.");
  if (chain.ready) {
    const { faucetForOwner } = await loadChain();
    const result = await faucetForOwner(address, amount);
    if (result.transaction) {
      return { cashMicro: 0, transaction: result.transaction, cluster: chain.cluster, needsSignature: true };
    }
    if (result.signature) {
      return confirmChainTx(accountId, result.signature);
    }
    throw new Error("Sign the faucet in your wallet.");
  }
  return withTx(async (client) => {
    const row = await client.query(`SELECT cash_micro FROM accounts WHERE id = $1 FOR UPDATE`, [accountId]);
    const cash = Number(row.rows[0]?.cash_micro ?? 0);
    if (cash + amount > 100_000_000_000) throw new Error("Paper balance stays under $100,000.");
    const next = cash + amount;
    await client.query(`UPDATE accounts SET cash_micro = $2 WHERE id = $1`, [accountId, next]);
    return { cashMicro: next };
  });
}

export async function confirmChainTx(accountId: string, signature: string) {
  await ready();
  const { confirmSignature, readVault } = await loadChain();
  await confirmSignature(signature);
  const account = await pool.query(`SELECT address FROM accounts WHERE id = $1`, [accountId]);
  const address = String(account.rows[0]?.address ?? "");
  const vault = await readVault(address);
  if (!vault) throw new Error("Vault not found after that transaction.");
  await pool.query(`UPDATE accounts SET cash_micro = $2 WHERE id = $1`, [accountId, vault.free]);
  return { cashMicro: vault.free, signature, gross: vault.gross, locked: vault.locked };
}

export async function withdraw(accountId: string, dollars: number) {
  await ready();
  const amount = dollarsToMicro(dollars);
  if (amount < 1) throw new Error("Enter an amount to withdraw.");
  const account = await pool.query(`SELECT address FROM accounts WHERE id = $1`, [accountId]);
  const address = String(account.rows[0]?.address ?? "");
  const { withdrawForOwner } = await loadChain();
  const built = await withdrawForOwner(address, amount);
  return { ...built, amountMicro: amount, needsSignature: true };
}

export async function placeOrder(
  accountId: string,
  input: {
    outcomeId: string;
    side: "buy" | "sell";
    pole?: "yes" | "no";
    mode: "market" | "limit";
    amountUsd: number;
    priceCents?: number;
    maker?: string;
    requestId?: string;
  },
) {
  if (input.mode === "limit") {
    throw new Error("Limit waits on the Bagwork book. Use market to take a 1-leg quote.");
  }
  const pole: "yes" | "no" = input.pole === "no" ? "no" : "yes";
  const legSide: "yes" | "no" = input.side === "sell" ? (pole === "yes" ? "no" : "yes") : pole;
  return acceptCombo(
    accountId,
    [{ outcomeId: input.outcomeId, side: legSide }],
    input.amountUsd,
    String(input.maker ?? ""),
    input.requestId,
  );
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
      const row = item as { outcomeId?: unknown; market_ticker?: unknown; side?: unknown };
      const outcomeId = String(row.outcomeId ?? row.market_ticker ?? "").slice(0, 120);
      if (!outcomeId) return [];
      const side: "yes" | "no" = row.side === "no" ? "no" : "yes";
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

function quoteWindow(picks: LegPick[]): "combo" | "single" {
  return picks.length <= 1 ? "single" : "combo";
}

function stillOpen(closesAt: Date | string | null | undefined) {
  if (!closesAt) return true;
  const t = typeof closesAt === "string" ? Date.parse(closesAt) : closesAt.getTime();
  if (!Number.isFinite(t)) return true;
  return t >= Date.now() - 4 * 60 * 60 * 1000;
}

async function legsFromIds(
  picks: LegPick[],
  opts: { quoteGate?: boolean; window?: "combo" | "single" } = { quoteGate: true },
): Promise<QuoteLeg[]> {
  const ids = picks.map((pick) => pick.outcomeId);
  const result = await pool.query(
    `SELECT o.*, q.title, q.id AS question_id, q.meta, q.source, q.closes_at FROM outcomes o JOIN questions q ON q.id = o.question_id WHERE o.id = ANY($1::text[])`,
    [ids],
  );
  const byId = new Map(result.rows.map((row) => [row.id as string, row]));
  const window = opts.window ?? quoteWindow(picks);
  const legs = picks.map((pick) => {
    const row = byId.get(pick.outcomeId);
    if (!row) throw new Error("Unknown leg.");
    if (opts.quoteGate !== false) {
      if (window === "combo" && !comboWindowOpen(row.closes_at as Date | string | null)) {
        throw new Error("That market is outside the 7-day Combo window.");
      }
      if (window === "single" && !stillOpen(row.closes_at as Date | string | null)) {
        throw new Error("This market is closed.");
      }
      if (!twoSided(row.price_tenths as number)) {
        throw new Error("That market has no live two-sided price.");
      }
    }
    const side: "yes" | "no" = pick.side === "no" ? "no" : "yes";
    const venueRow = (row.meta?.venues as Record<string, { venue?: string; marketTicker?: string }> | undefined)?.[pick.outcomeId];
    const venue: "polymarket" | "kalshi" = venueRow?.venue === "kalshi" || row.source === "kalshi" ? "kalshi" : "polymarket";
    const storedKeys = Array.isArray(row.meta?.exclusionKeys) ? (row.meta.exclusionKeys as string[]).map(String) : [];
    return {
      questionId: row.question_id as string,
      outcomeId: row.id as string,
      priceTenths: row.price_tenths as number,
      title: row.title as string,
      name: side === "no" ? `No ${row.name}` : (row.name as string),
      color: row.color as string,
      badge: row.badge as string,
      side,
      venue,
      marketTicker: venueRow?.marketTicker || (row.source === "kalshi" ? String(row.question_id) : undefined),
      exclusionKeys: storedKeys.length ? storedKeys : [String(row.question_id), `fam:${venue}:${String(row.question_id)}`],
    };
  });
  for (let i = 0; i < legs.length; i++) {
    for (let j = i + 1; j < legs.length; j++) {
      if (exclusionOverlap(legs[i].exclusionKeys, legs[j].exclusionKeys)) {
        throw new Error("Those markets cannot share a Combo. They are the same event or a correlated book.");
      }
    }
  }
  return legs.map((leg) => {
    const { exclusionKeys, ...rest } = leg;
    void exclusionKeys;
    return rest;
  });
}

async function outcomeByTicker(ticker: string) {
  const direct = await pool.query(
    `SELECT o.*, q.title, q.id AS question_id, q.meta, q.source FROM outcomes o JOIN questions q ON q.id = o.question_id WHERE o.id = $1`,
    [ticker],
  );
  if (direct.rows[0]) return direct.rows[0];
  const listed = await pool.query(`SELECT o.*, q.title, q.id AS question_id, q.meta, q.source FROM outcomes o JOIN questions q ON q.id = o.question_id`);
  return listed.rows.find((row) => {
    const venues = row.meta?.venues as Record<string, { marketTicker?: string }> | undefined;
    return venues?.[row.id]?.marketTicker === ticker;
  });
}

export async function createQuoteRequest(accountId: string, picks: LegPick[], stakeUsd: number) {
  await ready();
  const resolved: LegPick[] = [];
  for (const pick of picks) {
    const row = await outcomeByTicker(pick.outcomeId);
    if (!row) throw new Error(`Unknown market ${pick.outcomeId}.`);
    resolved.push({ outcomeId: row.id as string, side: pick.side });
  }
  const legs = await legsFromIds(resolved);
  const stake = dollarsToMicro(stakeUsd);
  const fee = takerFee(stake);
  const userCost = stake - fee;
  const id = randomUUID();
  const expires = new Date(Date.now() + 90_000);
  await pool.query(
    `INSERT INTO quote_requests (id, account_id, version, book_seq, status, bet_micro, fee_micro, user_cost_micro, expires_at, legs)
     VALUES ($1,$2,1,0,'open',$3,$4,$5,$6,$7::jsonb)`,
    [id, accountId, stake, fee, userCost, expires, JSON.stringify(legs)],
  );
  return {
    request: {
      id,
      user_id: accountId,
      version: 1,
      book_seq: 0,
      status: "open",
      bet_amount: stake / 1_000_000,
      expires_at: expires.toISOString(),
      legs,
    },
    quotes: [] as { id: string; maker: string; payout_odds: number; user_cost: number; total_payout: number; book_seq: number; status: string }[],
    feeMicro: fee,
    userCostMicro: userCost,
  };
}

export async function listMakerQuotes(requestId: string) {
  await ready();
  const quotes = await pool.query(
    `SELECT * FROM quotes WHERE request_id = $1 AND status IN ('pending', 'open') AND expires_at > now() ORDER BY payout_micro DESC`,
    [requestId],
  );
  return quotes.rows.map((row) => ({
    maker: String(row.maker_name),
    payoutMicro: Number(row.payout_micro),
    multiplier: Number(row.payout_odds),
    makerAddress: row.maker_address ? String(row.maker_address) : undefined,
    quoteId: String(row.id),
  }));
}

export async function waitForMakerQuotes(requestId: string, ms = 4_000) {
  const started = Date.now();
  while (Date.now() - started < ms) {
    const quotes = await listMakerQuotes(requestId);
    if (quotes.length > 0) return quotes;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return [];
}

export async function fillKeelQuote(requestId: string) {
  await ready();
  const existing = await listMakerQuotes(requestId);
  if (existing.length > 0) return existing;
  const request = await pool.query(`SELECT * FROM quote_requests WHERE id = $1 AND status = 'open' AND expires_at > now()`, [requestId]);
  const row = request.rows[0];
  if (!row) return [];
  const legs = row.legs as QuoteLeg[];
  const stake = Number(row.bet_micro);
  let quoted;
  try {
    quoted = quoteCombo(legs, stake);
  } catch {
    return [];
  }
  const best = quoted.quotes[0];
  if (!best) return [];
  const { keelKeypair } = await loadChain();
  const makerAddress = keelKeypair().publicKey.toBase58();
  const claimed = await pool.query(`UPDATE quote_requests SET status = 'quoted', book_seq = $2 WHERE id = $1 AND status = 'open' RETURNING id`, [
    requestId,
    quoted.quotes.length,
  ]);
  if (!claimed.rows[0]) return listMakerQuotes(requestId);
  for (const [index, maker] of quoted.quotes.entries()) {
    await pool.query(
      `INSERT INTO quotes (id, request_id, maker_name, payout_odds, user_cost_micro, payout_micro, book_seq, status, expires_at, maker_address)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'pending', now() + interval '90 seconds',$8)`,
      [randomUUID(), requestId, maker.maker, maker.multiplier, maker.userCostMicro, maker.payoutMicro, index + 1, makerAddress],
    );
  }
  return listMakerQuotes(requestId);
}

export async function getQuoteRequest(accountId: string, id: string) {
  await ready();
  const request = await pool.query(`SELECT * FROM quote_requests WHERE id = $1 AND account_id = $2`, [id, accountId]);
  if (!request.rows[0]) return null;
  const quotes = await pool.query(`SELECT * FROM quotes WHERE request_id = $1 ORDER BY payout_micro DESC`, [id]);
  return { quote_request: request.rows[0], quotes: quotes.rows };
}

export async function commitQuoteRequest(
  accountId: string,
  requestId: string,
  input: { expectedVersion: number; quoteId: string; bookSeq: number; minOdds: number; signature?: string },
) {
  await ready();
  const request = await pool.query(`SELECT * FROM quote_requests WHERE id = $1 AND account_id = $2`, [requestId, accountId]);
  const row = request.rows[0];
  if (!row) throw new Error("Quote request not found.");
  if (row.status !== "open" && row.status !== "quoted" && row.status !== "active") throw new Error("QUOTE_CHANGED");
  if (Number(row.version) !== input.expectedVersion) throw new Error("QUOTE_CHANGED");
  if (new Date(row.expires_at).getTime() < Date.now()) throw new Error("QUOTE_EXPIRED");
  const quote = await pool.query(`SELECT * FROM quotes WHERE id = $1 AND request_id = $2`, [input.quoteId, requestId]);
  const chosen = quote.rows[0];
  if (!chosen) throw new Error("QUOTE_CHANGED");
  if (Number(chosen.payout_odds) < input.minOdds) throw new Error("QUOTE_CHANGED");
  const legs = row.legs as QuoteLeg[];
  const stake = Number(row.bet_micro);
  const fee = Number(row.fee_micro);
  const userCost = Number(row.user_cost_micro);
  const payout = Number(chosen.payout_micro);
  const mmRisk = payout - userCost;
  if (!chainStatus().ready) throw new Error("Devnet is not configured. Set SOLANA_PAYER_KEY in apps/web/.env.");
  const { confirmSignature, lockParlayOnChain, readVault, keelKeypair } = await loadChain();
  const owner = await pool.query(`SELECT address FROM accounts WHERE id = $1`, [accountId]);
  const address = String(owner.rows[0]?.address ?? "");
  let signature = input.signature?.trim() || null;
  if (signature) await confirmSignature(signature);
  else {
    const lockedOnChain = await lockParlayOnChain(
      userCost,
      mmRisk,
      fee,
      address,
      chosen.maker_address ? String(chosen.maker_address) : undefined,
    );
    if (lockedOnChain.transaction) {
      await pool.query(`UPDATE quotes SET expires_at = now() + interval '90 seconds' WHERE id = $1`, [input.quoteId]);
      return {
        needsSignature: true,
        transaction: lockedOnChain.transaction,
        quote_id: input.quoteId,
        payoutMicro: payout,
        feeMicro: fee,
        userCostMicro: userCost,
        multiplier: Number(chosen.payout_odds),
        maker: String(chosen.maker_name),
      };
    }
    signature = lockedOnChain.signature ?? null;
  }
  if (!signature) throw new Error("Sign the lock in your wallet.");
  const vault = await readVault(address);
  if (!vault) throw new Error("Vault not found after the lock.");
  return withTx(async (client) => {
    await client.query(
      `SELECT id FROM accounts WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
      [[accountId, HOUSE_ID].sort()],
    );
    await client.query(`UPDATE accounts SET cash_micro = $2 WHERE id = $1`, [accountId, vault.free]);
    await client.query(`UPDATE quote_requests SET status = 'committed' WHERE id = $1`, [requestId]);
    await client.query(`UPDATE quotes SET status = 'executed' WHERE id = $1`, [input.quoteId]);
    const id = randomUUID();
    await client.query(
      `INSERT INTO combo_positions (id, account_id, stake_micro, payout_micro, fee_micro, multiplier, status, legs, maker_name, request_id, quote_id, user_cost_micro, lock_signature, maker_address)
       VALUES ($1,$2,$3,$4,$5,$6,'executed',$7::jsonb,$8,$9,$10,$11,$12,$13)`,
      [
        id,
        accountId,
        stake,
        payout,
        fee,
        Number(chosen.payout_odds),
        JSON.stringify(legs),
        chosen.maker_name,
        requestId,
        input.quoteId,
        userCost,
        signature,
        chosen.maker_address ?? keelKeypair().publicKey.toBase58(),
      ],
    );
    await client.query(
      `INSERT INTO chain_ops (id, rfq_id, account_id, instruction, signature, cluster, status)
       VALUES ($1,$2,$3,'lock_parlay',$4,'devnet',$5)`,
      [randomUUID(), id, accountId, signature, "confirmed"],
    );
    return {
      id,
      quote_id: input.quoteId,
      payoutMicro: payout,
      feeMicro: fee,
      userCostMicro: userCost,
      multiplier: Number(chosen.payout_odds),
      maker: String(chosen.maker_name),
      signature,
      cashMicro: vault.free,
    };
  });
}

export async function previewCombo(picks: LegPick[], stakeUsd: number) {
  await ready();
  const legs = await legsFromIds(picks);
  const stake = dollarsToMicro(stakeUsd);
  return { ...quoteCombo(legs, stake), legs, stakeMicro: stake };
}

async function postedQuote(accountId: string, maker: string, requestId?: string) {
  if (!requestId) return null;
  const row = await pool.query(
    `SELECT q.*, r.bet_micro, r.fee_micro, r.legs, r.account_id
     FROM quotes q JOIN quote_requests r ON r.id = q.request_id
     WHERE q.request_id = $1 AND r.account_id = $2 AND q.expires_at > now() AND q.status = 'pending'
     ORDER BY CASE WHEN q.maker_name = $3 THEN 0 ELSE 1 END, q.payout_micro DESC
     LIMIT 1`,
    [requestId, accountId, maker],
  );
  return row.rows[0] ?? null;
}

async function writeAcceptedCombo(
  accountId: string,
  picks: LegPick[],
  stakeUsd: number,
  maker: string,
  signature: string | null,
  alreadyLocked: boolean,
  requestId?: string,
) {
  const posted = await postedQuote(accountId, maker, requestId);
  if (!posted) throw new Error("That quote expired. Ask for a new one.");
  const stake = Number(posted.bet_micro);
  const requested = dollarsToMicro(stakeUsd);
  if (!Number.isFinite(requested) || Math.abs(requested - stake) > 10_000) {
    throw new Error("That quote is for a different stake. Ask for a new one.");
  }
  const legs = posted.legs as QuoteLeg[];
  const fee = Number(posted.fee_micro);
  const userCost = Number(posted.user_cost_micro);
  const pick = {
    maker: String(posted.maker_name),
    payoutMicro: Number(posted.payout_micro),
    multiplier: Number(posted.payout_odds),
  };
  if (!signature) throw new Error("Sign the lock in your wallet.");
  if (!alreadyLocked) throw new Error("Sign the lock in your wallet.");
  const { readVault, keelKeypair } = await loadChain();
  const owner = await pool.query(`SELECT address FROM accounts WHERE id = $1`, [accountId]);
  const vault = await readVault(String(owner.rows[0]?.address ?? ""));
  if (!vault) throw new Error("Vault not found after the lock.");
  const makerAddress = posted?.maker_address ? String(posted.maker_address) : keelKeypair().publicKey.toBase58();
  return withTx(async (client) => {
    await client.query(`SELECT id FROM accounts WHERE id = $1 FOR UPDATE`, [accountId]);
    const seen = await client.query(`SELECT id FROM combo_positions WHERE lock_signature = $1`, [signature]);
    if (seen.rows[0]) throw new Error("That lock is already recorded.");
    const savedRequest = String(posted.request_id);
    const quoteId = String(posted.id);
    const fresh = await client.query(`SELECT status FROM quotes WHERE id = $1 FOR UPDATE`, [quoteId]);
    if (fresh.rows[0]?.status !== "pending") throw new Error("That quote is already filled.");
    await client.query(`UPDATE accounts SET cash_micro = $2 WHERE id = $1`, [accountId, vault.free]);
    const id = randomUUID();
    await client.query(`UPDATE quote_requests SET status = 'committed' WHERE id = $1`, [savedRequest]);
    await client.query(`UPDATE quotes SET status = 'executed' WHERE id = $1`, [quoteId]);
    await client.query(
      `INSERT INTO combo_positions (id, account_id, stake_micro, payout_micro, fee_micro, multiplier, status, legs, maker_name, request_id, quote_id, user_cost_micro, lock_signature, maker_address)
       VALUES ($1,$2,$3,$4,$5,$6,'executed',$7::jsonb,$8,$9,$10,$11,$12,$13)`,
      [id, accountId, stake, pick.payoutMicro, fee, pick.multiplier, JSON.stringify(legs), pick.maker, savedRequest, quoteId, userCost, signature, makerAddress],
    );
    await client.query(
      `INSERT INTO chain_ops (id, rfq_id, account_id, instruction, signature, cluster, status)
       VALUES ($1,$2,$3,'lock_parlay',$4,'devnet',$5)`,
      [randomUUID(), id, accountId, signature, "confirmed"],
    );
    return {
      id,
      rfq_id: id,
      quote_id: quoteId,
      quote_request_id: savedRequest,
      status: "executed",
      payoutMicro: pick.payoutMicro,
      feeMicro: fee,
      userCostMicro: userCost,
      multiplier: pick.multiplier,
      maker: pick.maker,
      chain: "confirmed" as const,
      signature,
      cashMicro: vault.free,
    };
  });
}

export async function acceptCombo(
  accountId: string,
  picks: LegPick[],
  stakeUsd: number,
  maker: string,
  requestId?: string,
) {
  await ready();
  const chainCfg = chainStatus();
  if (!chainCfg.ready) throw new Error("Devnet is not configured. Set SOLANA_PAYER_KEY in apps/web/.env.");
  const { readVault, lockParlayOnChain } = await loadChain();
  const owner = await pool.query(`SELECT address FROM accounts WHERE id = $1`, [accountId]);
  const address = String(owner.rows[0]?.address ?? "");
  if (!looksLikeSolanaAddress(address)) throw new Error("Sign in with a Solana wallet.");
  const posted = await postedQuote(accountId, maker, requestId);
  if (!posted) throw new Error("No quote in time. Try again in a moment.");
  if (new Date(posted.expires_at).getTime() < Date.now()) throw new Error("That quote expired. Ask for a new one.");
  const stake = Number(posted.bet_micro);
  const requested = dollarsToMicro(stakeUsd);
  if (!Number.isFinite(requested) || Math.abs(requested - stake) > 10_000) {
    throw new Error("That quote is for a different stake. Ask for a new one.");
  }
  const userCost = Number(posted.user_cost_micro);
  const fee = Number(posted.fee_micro);
  const mmRisk = Number(posted.payout_micro) - userCost;
  const vault = await readVault(address);
  if (!vault) throw new Error("Deposit test USDC to open your vault first.");
  if (vault.free < userCost + fee) throw new Error("Not enough free USDC in your vault.");
  const lockedOnChain = await lockParlayOnChain(
    userCost,
    mmRisk,
    fee,
    address,
    posted.maker_address ? String(posted.maker_address) : undefined,
  );
  if (!lockedOnChain.transaction) throw new Error("Sign the lock in your wallet.");
  await pool.query(`UPDATE quotes SET expires_at = now() + interval '90 seconds' WHERE id = $1`, [posted.id]);
  return {
    needsSignature: true,
    transaction: lockedOnChain.transaction,
    payoutMicro: Number(posted.payout_micro),
    feeMicro: Number(posted.fee_micro),
    userCostMicro: userCost,
    multiplier: Number(posted.payout_odds),
    maker: String(posted.maker_name),
    requestId: String(posted.request_id),
  };
}

export async function confirmCombo(
  accountId: string,
  picks: LegPick[],
  stakeUsd: number,
  maker: string,
  signature: string,
  requestId?: string,
) {
  await ready();
  const { confirmSignature } = await loadChain();
  await confirmSignature(signature);
  return writeAcceptedCombo(accountId, picks, stakeUsd, maker, signature, true, requestId);
}

async function cashOutAmounts(row: { legs: QuoteLeg[]; payout_micro: unknown; stake_micro: unknown; user_cost_micro: unknown; fee_micro: unknown }) {
  const legs = row.legs;
  const fresh = await legsFromIds(
    legs.map((leg) => ({ outcomeId: leg.outcomeId, side: leg.side === "no" ? "no" : "yes" })),
    { quoteGate: false },
  );
  const probability = fresh.reduce((acc, leg) => acc * (legTenths(leg) / 1000), 1);
  const payout = Number(row.payout_micro);
  const stake = Number(row.stake_micro);
  const userCost = Number(row.user_cost_micro ?? stake - Number(row.fee_micro ?? 0));
  const bid = Math.min(payout, cashoutBid(payout, probability));
  if (bid <= 0) throw new Error("No bid on this combo.");
  return { payout, userCost, bid };
}

async function closeCashedOut(accountId: string, comboId: string, signature: string, bidMicro: number) {
  const { confirmSignature, readVault } = await loadChain();
  await confirmSignature(signature);
  const owner = await pool.query(`SELECT address FROM accounts WHERE id = $1`, [accountId]);
  const vault = await readVault(String(owner.rows[0]?.address ?? ""));
  if (!vault) throw new Error("Vault not found after the cash-out.");
  return withTx(async (client) => {
    const locked = await client.query(
      `SELECT * FROM combo_positions WHERE id = $1 AND account_id = $2 AND status IN ('open', 'executed') FOR UPDATE`,
      [comboId, accountId],
    );
    if (!locked.rows[0]) throw new Error("That combo is already closed.");
    await client.query(`SELECT id FROM accounts WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`, [[accountId, HOUSE_ID].sort()]);
    await client.query(`UPDATE accounts SET cash_micro = $2 WHERE id = $1`, [accountId, vault.free]);
    await client.query(`UPDATE combo_positions SET status = 'cashed_out', settle_signature = $2 WHERE id = $1`, [comboId, signature]);
    await client.query(
      `INSERT INTO chain_ops (id, rfq_id, account_id, instruction, signature, cluster, status)
       VALUES ($1,$2,$3,'cashout',$4,'devnet','confirmed')`,
      [randomUUID(), comboId, accountId, signature],
    );
    return { bidMicro, signature, cashMicro: vault.free };
  });
}

export async function cashOut(accountId: string, comboId: string) {
  await ready();
  if (!chainStatus().ready) throw new Error("Devnet is not configured. Set SOLANA_PAYER_KEY in apps/web/.env.");
  const result = await pool.query(
    `SELECT c.*, a.address FROM combo_positions c
     JOIN accounts a ON a.id = c.account_id
     WHERE c.id = $1 AND c.account_id = $2 AND c.status IN ('open', 'executed')`,
    [comboId, accountId],
  );
  const row = result.rows[0];
  if (!row) throw new Error("That combo is already closed.");
  const { payout, userCost, bid } = await cashOutAmounts(row);
  const { cashOutForOwner } = await loadChain();
  const prepared = await cashOutForOwner(
    userCost,
    payout,
    bid,
    String(row.address),
    row.maker_address ? String(row.maker_address) : undefined,
  );
  if (!prepared.transaction) throw new Error("Sign the cash-out in your wallet.");
  return { needsSignature: true, transaction: prepared.transaction, bidMicro: bid };
}

export async function confirmCashOut(accountId: string, comboId: string, signature: string) {
  await ready();
  if (!signature) throw new Error("Sign the cash-out in your wallet.");
  const result = await pool.query(
    `SELECT c.*, a.address FROM combo_positions c
     JOIN accounts a ON a.id = c.account_id
     WHERE c.id = $1 AND c.account_id = $2 AND c.status IN ('open', 'executed')`,
    [comboId, accountId],
  );
  const row = result.rows[0];
  if (!row) throw new Error("That combo is already closed.");
  const { bid } = await cashOutAmounts(row);
  return closeCashedOut(accountId, comboId, signature, bid);
}

export async function portfolio(accountId: string): Promise<{
  positions: PositionView[];
  orders: OrderView[];
  quotes: QuoteRequestView[];
  combos: ComboView[];
}> {
  await ready();
  const positions = await pool.query(
    `SELECT s.*, o.name, o.price_tenths, o.image_url, o.badge, o.color, q.id AS question_id, q.slug, q.title
     FROM share_positions s
     JOIN outcomes o ON o.id = s.outcome_id
     JOIN questions q ON q.id = o.question_id
     WHERE s.account_id = $1 AND s.shares_micro > 0`,
    [accountId],
  );
  const orders = await pool.query(
    `SELECT r.*, q.title, q.slug, o.name FROM orders r
     JOIN questions q ON q.id = r.question_id
     JOIN outcomes o ON o.id = r.outcome_id
     WHERE r.account_id = $1 AND r.status = 'open' ORDER BY r.created_at DESC`,
    [accountId],
  );
  const quotes = await pool.query(
    `SELECT id, status, bet_micro, fee_micro, user_cost_micro, expires_at, legs
     FROM quote_requests
     WHERE account_id = $1 AND status IN ('open', 'quoted')
     ORDER BY created_at DESC
     LIMIT 30`,
    [accountId],
  );
  const combos = await pool.query(
    `SELECT * FROM combo_positions WHERE account_id = $1 ORDER BY created_at DESC LIMIT 30`,
    [accountId],
  );
  const indexed = await chainLocksFor(accountId);
  const indexedSignatures = new Set(indexed.filter((row) => row.in_book).map((row) => row.signature));
  const chainOnly = indexed.filter((row) => !row.in_book);
  const painted = await paintCrests([
    ...combos.rows.map((row) => (Array.isArray(row.legs) ? row.legs : []) as ComboView["legs"]),
    ...quotes.rows.map((row) => (Array.isArray(row.legs) ? row.legs : []) as ComboView["legs"]),
  ]).catch(() => null);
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
      imageUrl: teamCrest(row.name) ?? row.image_url ?? null,
      badge: row.badge ?? "",
      color: row.color ?? "#2a2a30",
    })),
    orders: orders.rows.map((row) => ({
      id: row.id,
      questionId: row.question_id,
      questionSlug: String(row.slug ?? ""),
      title: row.title,
      outcomeId: row.outcome_id,
      name: row.name,
      side: row.side,
      priceTenths: row.price_tenths,
      remainingMicro: Number(row.remaining_micro),
      reservedMicro: Number(row.reserved_micro),
    })),
    quotes: quotes.rows.map((row, index) => ({
      id: row.id,
      status: row.status,
      stakeMicro: Number(row.bet_micro),
      userCostMicro: Number(row.user_cost_micro),
      feeMicro: Number(row.fee_micro),
      expiresAt: new Date(row.expires_at).toISOString(),
      legs: painted?.[combos.rows.length + index] ?? row.legs,
    })),
    combos: [
      ...combos.rows.map((row, index) => ({
        id: row.id,
        stakeMicro: Number(row.stake_micro),
        payoutMicro: Number(row.payout_micro),
        feeMicro: Number(row.fee_micro),
        multiplier: Number(row.multiplier),
        status: row.status,
        makerName: row.maker_name,
        createdAt: new Date(row.created_at).toISOString(),
        lockSignature: row.lock_signature ?? null,
        settleSignature: row.settle_signature ?? null,
        onChain: indexedSignatures.has(String(row.lock_signature ?? "")),
        legs: painted?.[index] ?? row.legs,
      })),
      ...chainOnly.map((row) => ({
        id: `chain-${row.signature}`,
        stakeMicro: Number(row.bet_micro),
        payoutMicro: Number(row.payout_micro),
        feeMicro: Number(row.fee_micro),
        multiplier: 0,
        status: "executed",
        makerName: "Vault",
        createdAt: new Date().toISOString(),
        lockSignature: row.signature,
        settleSignature: null,
        onChain: true,
        legs: [],
      })),
    ],
  };
}

async function paintCrests(groups: ComboView["legs"][]): Promise<ComboView["legs"][]> {
  const ids = [...new Set(groups.flatMap((legs) => legs.map((leg) => leg.outcomeId).filter(Boolean)))];
  if (ids.length === 0) return groups;
  const result = await pool.query(`SELECT id, image_url FROM outcomes WHERE id = ANY($1::text[])`, [ids]);
  const images = new Map(result.rows.map((row) => [row.id as string, (row.image_url as string | null) ?? null]));
  return groups.map((legs) =>
    legs.map((leg) => ({ ...leg, imageUrl: teamCrest(leg.name) ?? leg.imageUrl ?? images.get(leg.outcomeId) ?? null })),
  );
}

async function chainLocksFor(accountId: string) {
  try {
    const result = await pool.query(
      `SELECT signature, slot, bet_micro, payout_micro, fee_micro, in_book
       FROM account_chain_locks
       WHERE account_id = $1`,
      [accountId],
    );
    return result.rows as {
      signature: string;
      slot: string | number;
      bet_micro: string | number;
      payout_micro: string | number;
      fee_micro: string | number;
      in_book: boolean;
    }[];
  } catch {
    return [];
  }
}

export async function accountChainSummary(accountId: string) {
  await ready();
  try {
    const [locks, outs, stats] = await Promise.all([
      pool.query(
        `SELECT count(*)::int AS n, count(*) FILTER (WHERE in_book)::int AS booked
         FROM account_chain_locks WHERE account_id = $1`,
        [accountId],
      ),
      pool.query(`SELECT count(*)::int AS n FROM account_chain_cash_outs WHERE account_id = $1`, [accountId]),
      pool.query(
        `SELECT volume_micro, fees_paid_micro, realized_pnl_micro, trade_count, last_slot
         FROM account_chain_stats WHERE account_id = $1`,
        [accountId],
      ),
    ]);
    const stat = stats.rows[0];
    return {
      locks: Number(locks.rows[0]?.n ?? 0),
      booked: Number(locks.rows[0]?.booked ?? 0),
      cashOuts: Number(outs.rows[0]?.n ?? 0),
      volumeMicro: Number(stat?.volume_micro ?? 0),
      feesMicro: Number(stat?.fees_paid_micro ?? 0),
      realizedPnlMicro: Number(stat?.realized_pnl_micro ?? 0),
      tradeCount: Number(stat?.trade_count ?? 0),
      lastSlot: stat?.last_slot == null ? null : Number(stat.last_slot),
    };
  } catch {
    return null;
  }
}

export async function settleOpenCombos() {
  await ready();
  if (!chainStatus().ready) throw new Error("Devnet is not configured. Set SOLANA_PAYER_KEY in apps/web/.env.");
  const { resolveVenueLeg } = await import("@bagwork/venues");
  const { settleOnChain, readVault } = await loadChain();
  const open = await pool.query(
    `SELECT c.*, a.address FROM combo_positions c
     JOIN accounts a ON a.id = c.account_id
     WHERE c.status IN ('open', 'executed')`,
  );
  for (const row of open.rows) {
    const legs = row.legs as QuoteLeg[];
    const results = await Promise.all(
      legs.map((leg) =>
        resolveVenueLeg({ venue: leg.venue, marketTicker: leg.marketTicker, side: leg.side }).catch(() => "open" as const),
      ),
    );
    const kind = settleKind(results);
    if (kind === null) continue;
    const stake = Number(row.stake_micro);
    const payout = Number(row.payout_micro);
    const accountId = row.account_id as string;
    const userCost = Number(row.user_cost_micro ?? stake - Number(row.fee_micro ?? 0));
    const signature = await settleOnChain(
      kind,
      userCost,
      payout,
      String(row.address ?? ""),
      row.maker_address ? String(row.maker_address) : undefined,
    );
    if (!signature) throw new Error("Settlement did not confirm on-chain.");
    const vault = await readVault(String(row.address ?? ""));
    await withTx(async (client) => {
      const locked = await client.query(
        `SELECT id FROM combo_positions WHERE id = $1 AND status IN ('open', 'executed') FOR UPDATE`,
        [row.id],
      );
      if (!locked.rows[0]) return;
      await client.query(`SELECT id FROM accounts WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`, [[accountId, HOUSE_ID].sort()]);
      if (vault) await client.query(`UPDATE accounts SET cash_micro = $2 WHERE id = $1`, [accountId, vault.free]);
      await client.query(`UPDATE combo_positions SET status = $2, settle_signature = $3 WHERE id = $1`, [
        row.id,
        kind === 2 ? "cancelled" : "settled",
        signature,
      ]);
      await client.query(
        `INSERT INTO chain_ops (id, rfq_id, account_id, instruction, signature, cluster, status)
         VALUES ($1,$2,$3,'settle',$4,'devnet','confirmed')`,
        [randomUUID(), row.id, accountId, signature],
      );
    });
  }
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
