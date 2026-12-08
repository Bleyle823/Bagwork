import "./env.js";
import { loadClobBook, loadKalshiBook, loadVenues, resolveVenueLeg } from "@bagwork/venues";
import { settleCredits, settleKind, type QuoteLeg } from "@bagwork/engine";
import { applyIndexerSchema, HOUSE_ID, openPool } from "./db.js";
import { persistQuestions, pruneStaleCatalog, upsertBook, upsertCandle } from "./persist.js";
import { indexChain } from "./chain.js";
import { readVaultFree, settleComboOnChain } from "./settle.js";
import { startClobSocket, tokenMap } from "./clob.js";
import { startPmxtWatch } from "./pmxt-watch.js";

function stayUp(error: unknown) {
  const err = error instanceof Error ? error : new Error(String(error));
  const code = (err as NodeJS.ErrnoException).code;
  console.error(JSON.stringify({ at: new Date().toISOString(), kind: "stay-up", message: err.message, code: code ?? null }));
}
process.on("uncaughtException", stayUp);
process.on("unhandledRejection", stayUp);

const catalogMs = Number(process.env.INDEX_INTERVAL_MS ?? 60_000);
const bookMs = Number(process.env.INDEX_BOOK_MS ?? 5_000);
const chainMs = Number(process.env.INDEX_CHAIN_MS ?? 8_000);
const once = process.env.INDEX_ONCE === "1";

async function settleParlays(pool: ReturnType<typeof openPool>) {
  const open = await pool.query(
    `SELECT c.*, a.address
     FROM combo_positions c
     JOIN accounts a ON a.id = c.account_id
     WHERE c.status IN ('open', 'executed')`,
  );
  let settled = 0;
  for (const row of open.rows) {
    const legs = row.legs as QuoteLeg[];
    const results = await Promise.all(
      legs.map((leg) => resolveVenueLeg({ venue: leg.venue, marketTicker: leg.marketTicker, side: leg.side }).catch(() => "open" as const)),
    );
    const kind = settleKind(results);
    if (kind === null) continue;
    const claimed = await pool.query(
      `UPDATE combo_positions SET status = 'settling' WHERE id = $1 AND status IN ('open', 'executed') RETURNING id`,
      [row.id],
    );
    if (!claimed.rows[0]) continue;
    const stake = Number(row.stake_micro);
    const payout = Number(row.payout_micro);
    const userCost = Number(row.user_cost_micro ?? stake - Number(row.fee_micro ?? 0));
    const credits = settleCredits(kind, stake, payout);
    let signature: string;
    try {
      signature = await settleComboOnChain(
        kind,
        userCost,
        payout,
        String(row.address ?? ""),
        row.maker_address ? String(row.maker_address) : undefined,
      );
    } catch (error) {
      await pool.query(`UPDATE combo_positions SET status = $2 WHERE id = $1`, [row.id, row.status]);
      console.error(error instanceof Error ? error.message : error);
      continue;
    }
    const free = await readVaultFree(String(row.address ?? ""));
    if (free != null) {
      await pool.query(`UPDATE accounts SET cash_micro = $2 WHERE id = $1`, [row.account_id, free]);
    }
    const status = kind === 2 ? "cancelled" : "settled";
    await pool.query(`UPDATE combo_positions SET status = $2, settled_payout_micro = $3, settle_signature = $4 WHERE id = $1`, [
      row.id,
      status,
      credits.user,
      signature,
    ]);
    await pool.query(
      `INSERT INTO chain_ops (id, rfq_id, account_id, instruction, signature, cluster, status)
       VALUES (gen_random_uuid(), $1, $2, 'settle', $3, 'devnet', 'confirmed')`,
      [row.id, row.account_id, signature],
    );
    settled += 1;
  }
  return settled;
}

async function rollPnl(pool: ReturnType<typeof openPool>) {
  await pool.query(
    `INSERT INTO pnl_daily (account_id, day, realized_micro, volume_micro, buys, sells)
     SELECT account_id, created_at::date,
       SUM(CASE WHEN side = 'sell' THEN notional_micro ELSE -notional_micro END),
       SUM(notional_micro),
       COUNT(*) FILTER (WHERE side = 'buy'),
       COUNT(*) FILTER (WHERE side = 'sell')
     FROM fills
     GROUP BY account_id, created_at::date
     ON CONFLICT (account_id, day) DO UPDATE SET
       realized_micro = EXCLUDED.realized_micro,
       volume_micro = EXCLUDED.volume_micro,
       buys = EXCLUDED.buys,
       sells = EXCLUDED.sells`,
  );
}

async function refreshHotBooks(pool: ReturnType<typeof openPool>) {
  const featured = await pool.query(
    `SELECT o.id, o.price_tenths, q.source, q.meta
     FROM outcomes o
     JOIN questions q ON q.id = o.question_id
     WHERE q.status IN ('open', 'live') AND q.closes_at > now()
     ORDER BY q.featured DESC, q.volume_micro DESC
     LIMIT 16`,
  );
  let updated = 0;
  for (const row of featured.rows) {
    const venues = (row.meta?.venues ?? {}) as Record<string, { venue?: string; tokenId?: string; marketTicker?: string }>;
    const venue = venues[row.id as string];
    if (venue?.tokenId) {
      const book = await loadClobBook(venue.tokenId).catch(() => null);
      if (!book) continue;
      await upsertBook(pool, {
        outcomeId: row.id,
        venue: "polymarket",
        tokenId: venue.tokenId,
        bids: book.bids.slice(0, 12),
        asks: book.asks.slice(0, 12),
        mid: book.mid,
      });
      if (book.mid) await upsertCandle(pool, row.id, book.mid);
      updated += 1;
      continue;
    }
    if ((venue?.venue === "kalshi" || row.source === "kalshi") && venue?.marketTicker) {
      const book = await loadKalshiBook(venue.marketTicker).catch(() => null);
      if (!book) continue;
      await upsertBook(pool, {
        outcomeId: row.id,
        venue: "kalshi",
        tokenId: venue.marketTicker,
        bids: book.bids,
        asks: book.asks,
        mid: book.mid,
      });
      if (book.mid) await upsertCandle(pool, row.id, book.mid);
      updated += 1;
    }
  }
  return updated;
}

async function catalogTick(pool: ReturnType<typeof openPool>) {
  const started = Date.now();
  const questions = await loadVenues({ books: false, history: true }).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    return [];
  });
  console.log(JSON.stringify({ at: new Date().toISOString(), kind: "venues", questions: questions.length }));
  if (questions.length === 0) return;
  const stored = await persistQuestions(pool, questions);
  await pruneStaleCatalog(pool, questions.map((question) => question.id)).catch((error) => console.error(error));
  const settled = await settleParlays(pool).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    return 0;
  });
  await rollPnl(pool).catch((error) => console.error(error instanceof Error ? error.message : error));
  console.log(JSON.stringify({ at: new Date().toISOString(), kind: "catalog", questions: questions.length, stored, settled, ms: Date.now() - started }));
}

function lockTick(work: () => Promise<void>) {
  let busy = false;
  return () => {
    if (busy) return;
    busy = true;
    work()
      .catch((error) => console.error(error instanceof Error ? error.message : error))
      .finally(() => {
        busy = false;
      });
  };
}

async function main() {
  const pool = openPool();
  await applyIndexerSchema(pool);
  console.log("bagwork indexer: Postgres + PMXT (when configured) + Solana RPC");
  await catalogTick(pool).catch((error) => console.error(error instanceof Error ? error.message : error));
  if (once) {
    await pool.end();
    return;
  }
  const tokens = async () => [...(await tokenMap(pool)).keys()];
  let cached: string[] = await tokens().catch(() => []);
  if (process.env.BAGWORK_PMXT_WATCH === "1") {
    startPmxtWatch(pool, bookMs);
  } else {
    startClobSocket(pool, () => cached);
  }
  setInterval(
    lockTick(() => catalogTick(pool)),
    catalogMs,
  );
  setInterval(
    lockTick(async () => {
      const books = await refreshHotBooks(pool);
      cached = await tokens().catch(() => cached);
      if (books) console.log(JSON.stringify({ at: new Date().toISOString(), kind: "books", books }));
    }),
    bookMs,
  );
  if (chainMs > 0) {
    setInterval(
      lockTick(async () => {
        const chain = await indexChain(pool);
        if (chain) console.log(JSON.stringify({ at: new Date().toISOString(), kind: "chain", chain }));
      }),
      chainMs,
    );
  }
}

await main();
