import type { Pool } from "pg";
import { loadClobBook, loadKalshiBook } from "@bagwork/venues";
import { upsertBook, upsertCandle } from "./persist.js";

type TrackRow = { outcome_id: string; venue: string; token_id: string | null };

async function trackedOutcomes(pool: Pool): Promise<TrackRow[]> {
  const result = await pool.query(
    `SELECT o.id AS outcome_id, COALESCE(bs.venue, q.source) AS venue, bs.token_id
     FROM outcomes o
     JOIN questions q ON q.id = o.question_id
     LEFT JOIN book_snapshots bs ON bs.outcome_id = o.id
     WHERE q.status IN ('open', 'live') AND q.closes_at > now()
     ORDER BY q.featured DESC, q.volume_micro DESC
     LIMIT 24`,
  );
  return result.rows as TrackRow[];
}

async function pollBooks(pool: Pool, rows: TrackRow[]) {
  for (const row of rows) {
    const venue = row.venue === "kalshi" ? "kalshi" : "polymarket";
    const ref = row.token_id;
    if (!ref) continue;
    const book = venue === "kalshi" ? await loadKalshiBook(ref).catch(() => null) : await loadClobBook(ref).catch(() => null);
    if (!book) continue;
    await upsertBook(pool, {
      outcomeId: row.outcome_id,
      venue,
      tokenId: ref,
      bids: book.bids,
      asks: book.asks,
      mid: book.mid,
    });
    if (book.mid) await upsertCandle(pool, row.outcome_id, book.mid);
  }
}

/** PMXT-backed refresh loop; use when BAGWORK_PMXT_WATCH=1 instead of raw Polymarket CLOB websocket. */
export function startPmxtWatch(pool: Pool, intervalMs = 2_000) {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const rows = await trackedOutcomes(pool);
      await pollBooks(pool, rows);
    } catch (error) {
      console.error("bagwork pmxt-watch", error instanceof Error ? error.message : error);
    } finally {
      busy = false;
    }
  };
  tick().catch(() => undefined);
  return setInterval(() => tick().catch(() => undefined), intervalMs);
}