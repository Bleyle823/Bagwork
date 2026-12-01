import { readFileSync } from "fs";
import { join } from "path";
import { randomUUID } from "crypto";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { CATALOG, HOUSE_ADDRESS, HOUSE_ID, LEADERBOARD } from "./catalog";
import { execute, type Book, type Resting, type Snap } from "./engine";
import { dollarsToMicro } from "./money";
import { cashoutBid, quoteCombo, takerFee, type QuoteLeg } from "./pricing";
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
  const mode = url.searchParams.get("sslmode");
  url.searchParams.delete("sslmode");
  url.searchParams.delete("channel_binding");
  const ssl = mode && mode !== "disable" ? { rejectUnauthorized: true } : undefined;
  return { connectionString: url.toString(), max: 5, connectionTimeoutMillis: 8_000, ssl };
}

export const pool = new Pool(connectionString ? poolOptions(connectionString) : undefined);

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

let pending: Promise<void> | null = null;
let rolledAt = 0;

async function bootstrap() {
  if (!connectionString) throw new Error("The book is unavailable.");
  const sql = readFileSync(join(process.cwd(), "migrations/001_init.sql"), "utf8");
  const client = await pool.connect();
  try {
    for (const statement of splitSql(sql)) {
      await client.query(statement);
    }
    const count = await client.query("SELECT count(*)::int AS n FROM questions");
    if (count.rows[0].n === 0) await seed(client);
  } finally {
    client.release();
  }
}

export async function ready() {
  if (!pending) {
    pending = bootstrap().catch((error) => {
      pending = null;
      throw error;
    });
  }
  await pending;
  if (Date.now() - rolledAt > 20_000) {
    rolledAt = Date.now();
    try {
      await rollClocks();
    } catch (error) {
      rethrow(error);
    }
  }
}

function resolveClose(spec: string, now: number): Date {
  if (spec.startsWith("+")) {
    const minutes = Number(spec.slice(1, -1));
    return new Date(now + minutes * 60_000);
  }
  return new Date(spec);
}

function walk(end: number, count: number, seed: number): number[] {
  let state = seed >>> 0;
  const rnd = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const start = Math.max(10, Math.min(990, end + Math.round((rnd() - 0.5) * 140)));
  const points: number[] = [];
  let value = start;
  for (let i = 0; i < count; i++) {
    const target = start + ((end - start) * (i + 1)) / count;
    value = value * 0.68 + target * 0.32 + (rnd() - 0.5) * 16;
    points.push(Math.max(5, Math.min(995, Math.round(value))));
  }
  points[points.length - 1] = end;
  return points;
}

async function seed(client: PoolClient) {
  const now = Date.now();
  await run(client, `INSERT INTO accounts (id, address, display_name, cash_micro) VALUES ($1,$2,$3,$4)`, [
    HOUSE_ID,
    HOUSE_ADDRESS,
    "Bagwork book",
    50_000_000_000_000,
  ]);

  const candles: { id: string; ts: Date; price: number }[] = [];
  for (const question of CATALOG) {
    await run(
      client,
      `INSERT INTO questions (id, slug, title, category, subcategory, kind, status, closes_at, volume_micro, rewards, frequency, featured, blurb, live, meta)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb)`,
      [
        question.id,
        question.slug,
        question.title,
        question.category,
        question.subcategory,
        question.kind,
        question.status,
        resolveClose(question.closesAt, now),
        Math.round(question.volume * 1_000_000),
        Boolean(question.rewards),
        question.frequency,
        Boolean(question.featured),
        question.blurb ?? null,
        question.live ? JSON.stringify(question.live) : null,
        question.meta ? JSON.stringify(question.meta) : null,
      ],
    );
    question.outcomes.forEach((outcome) => {
      const points = walk(outcome.price, 32, outcome.id.split("").reduce((sum, char) => sum + char.charCodeAt(0), 1));
      points.forEach((price, step) => {
        candles.push({
          id: outcome.id,
          ts: new Date(now - (points.length - 1 - step) * 24 * 3600_000),
          price,
        });
      });
    });
    for (const [index, outcome] of question.outcomes.entries()) {
      await run(
        client,
        `INSERT INTO outcomes (id, question_id, name, short_name, price_tenths, color, sort_order, badge, pin)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [outcome.id, question.id, outcome.name, outcome.short, outcome.price, outcome.color, index, outcome.badge, Boolean(outcome.pin)],
      );
      await run(
        client,
        `INSERT INTO share_positions (account_id, outcome_id, shares_micro, cost_micro) VALUES ($1,$2,$3,0)`,
        [HOUSE_ID, outcome.id, 2_000_000_000_000],
      );
    }
  }

  for (let i = 0; i < candles.length; i += 250) {
    const chunk = candles.slice(i, i + 250);
    const params: unknown[] = [];
    const values = chunk.map((row, index) => {
      params.push(row.id, row.ts, row.price);
      return `($${index * 3 + 1},$${index * 3 + 2},$${index * 3 + 3})`;
    });
    await run(client, `INSERT INTO candles (outcome_id, ts, price_tenths) VALUES ${values.join(",")}`, params);
  }

  const names = LEADERBOARD.map(([name]) => name);
  let n = 0;
  for (const question of CATALOG.slice(0, 16)) {
    const outcome = question.outcomes[0];
    for (let i = 0; i < 3; i++) {
      const notional = (25 + ((n * 53) % 480)) * 1_000_000;
      const shares = Math.floor((notional * 1000) / outcome.price);
      await run(
        client,
        `INSERT INTO fills (id, account_id, question_id, outcome_id, side, price_tenths, shares_micro, notional_micro, taker_name, created_at)
         VALUES ($1,NULL,$2,$3,'buy',$4,$5,$6,$7,$8)`,
        [randomUUID(), question.id, outcome.id, outcome.price, shares, notional, names[n % names.length], new Date(now - (n + 1) * 3_600_000)],
      );
      n += 1;
    }
  }

  for (const [name, pnl, volume] of LEADERBOARD) {
    await run(
      client,
      `INSERT INTO leaderboard (id, display_name, pnl_micro, volume_micro, period) VALUES ($1,$2,$3,$4,'week')`,
      [`week-${name}`, name, pnl * 1_000_000, volume * 1_000_000],
    );
  }
}

async function rollClocks() {
  const { rows } = await pool.query(
    `SELECT id, closes_at, frequency FROM questions WHERE status = 'open' AND frequency <> 'futures' AND closes_at < now()`,
  );
  for (const row of rows) {
    let next = new Date(row.closes_at).getTime();
    const step = row.frequency === "15m" ? 15 * 60_000 : 24 * 3600_000;
    while (next < Date.now()) next += step;
    await pool.query(`UPDATE questions SET closes_at = $2 WHERE id = $1`, [row.id, new Date(next)]);
  }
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
    `SELECT f.*, q.title FROM fills f JOIN questions q ON q.id = f.question_id ORDER BY f.created_at DESC LIMIT $1`,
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

export async function leaderboard() {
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

export async function searchAll(q: string) {
  const questions = await listQuestions({ q });
  const needle = q.replace(/[%_\\]/g, "").slice(0, 40);
  const traders = (await leaderboard()).filter((row) => row.name.includes(needle.toLowerCase()));
  return { questions: questions.slice(0, 8), traders };
}

async function withTx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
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
    await client.query(`INSERT INTO sessions (token_hash, account_id) VALUES ($1,$2)`, [tokenHash, id]);
    return { accountId: id, address, displayName: name, cashMicro: 1_000_000_000 } satisfies SessionView;
  });
}

export async function sessionByHash(tokenHash: string): Promise<SessionView | null> {
  await ready();
  const result = await pool.query(
    `SELECT a.id, a.address, a.display_name, a.cash_micro
     FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = $1`,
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
  if (amount < 1_000_000 || amount > 10_000_000_000) throw new Error("Deposit between $1 and $10,000 of paper USDC.");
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
          outcomeId: row.outcome_id as string,
          side: row.side as "buy" | "sell",
          price: row.price_tenths as number,
          remaining: Number(row.remaining_micro),
          reserved: Number(row.reserved_micro),
        })),
    };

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

    for (const outcome of result.book.outcomes) {
      await client.query(`UPDATE outcomes SET price_tenths = $2 WHERE id = $1`, [outcome.id, outcome.price]);
      await client.query(
        `INSERT INTO candles (outcome_id, ts, price_tenths) VALUES ($1, $2, $3)
         ON CONFLICT (outcome_id, ts) DO UPDATE SET price_tenths = EXCLUDED.price_tenths`,
        [outcome.id, new Date(), outcome.price],
      );
      await upsertShares(client, HOUSE_ID, outcome.id, outcome.houseShares, 0);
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
      const order: Resting = result.newOrder;
      await client.query(
        `INSERT INTO orders (id, account_id, question_id, outcome_id, side, price_tenths, qty_micro, remaining_micro, reserved_micro, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'open')`,
        [order.id, accountId, questionId, order.outcomeId, order.side, order.price, order.remaining, order.remaining, order.reserved],
      );
    }
    for (const fill of result.fills) {
      await client.query(
        `INSERT INTO fills (id, account_id, question_id, outcome_id, side, price_tenths, shares_micro, notional_micro, taker_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [randomUUID(), accountId, questionId, fill.outcomeId, input.side, fill.price, fill.shares, fill.cost, name],
      );
    }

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

async function legsFromIds(ids: string[]): Promise<QuoteLeg[]> {
  const result = await pool.query(
    `SELECT o.*, q.title, q.id AS question_id FROM outcomes o JOIN questions q ON q.id = o.question_id WHERE o.id = ANY($1::text[])`,
    [ids],
  );
  const byId = new Map(result.rows.map((row) => [row.id as string, row]));
  return ids.map((id) => {
    const row = byId.get(id);
    if (!row) throw new Error("Unknown leg.");
    return {
      questionId: row.question_id,
      outcomeId: row.id,
      priceTenths: row.price_tenths,
      title: row.title,
      name: row.name,
      color: row.color,
      badge: row.badge,
    };
  });
}

export async function previewCombo(outcomeIds: string[], stakeUsd: number) {
  await ready();
  const legs = await legsFromIds(outcomeIds);
  const stake = dollarsToMicro(stakeUsd);
  return { ...quoteCombo(legs, stake), legs, stakeMicro: stake };
}

export async function acceptCombo(accountId: string, outcomeIds: string[], stakeUsd: number, maker: string) {
  await ready();
  const stake = dollarsToMicro(stakeUsd);
  return withTx(async (client) => {
    const legs = await legsFromIds(outcomeIds);
    const quoted = quoteCombo(legs, stake);
    const pick = quoted.quotes.find((quote) => quote.maker === maker) ?? quoted.quotes[0];
    const fee = takerFee(stake);
    const account = await client.query(`SELECT cash_micro FROM accounts WHERE id = $1 FOR UPDATE`, [accountId]);
    const cash = Number(account.rows[0]?.cash_micro ?? 0);
    if (cash < stake + fee) throw new Error("Not enough cash. Deposit paper USDC to place this combo.");
    await client.query(`UPDATE accounts SET cash_micro = $2 WHERE id = $1`, [accountId, cash - stake - fee]);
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
    const fresh = await legsFromIds(legs.map((leg) => leg.outcomeId));
    const probability = fresh.reduce((acc, leg) => acc * (leg.priceTenths / 1000), 1);
    const bid = cashoutBid(Number(row.payout_micro), probability);
    if (bid <= 0) throw new Error("No bid on this combo.");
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
