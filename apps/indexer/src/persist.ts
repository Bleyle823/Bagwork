import type { Pool } from "pg";
import type { RemoteQuestion } from "@bagwork/venues";
import { HOUSE_ID } from "./db.js";

function sparseCandles(points: Map<number, number>, max = 180) {
  const entries = [...points.entries()].sort((left, right) => left[0] - right[0]);
  if (entries.length <= max) return entries;
  const step = (entries.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, index) => entries[Math.round(index * step)] ?? entries[entries.length - 1]);
}

export async function persistQuestions(pool: Pool, questions: RemoteQuestion[]) {
  let written = 0;
  for (const question of questions) {
    try {
    await pool.query(
      `INSERT INTO questions (id, slug, title, category, subcategory, kind, status, closes_at, volume_micro, rewards, frequency, featured, image_url, source, external_id, meta)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,false,$10,$11,$12,$13,$14,$15::jsonb)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         volume_micro = GREATEST(questions.volume_micro, EXCLUDED.volume_micro),
         meta = EXCLUDED.meta,
         image_url = EXCLUDED.image_url,
         featured = EXCLUDED.featured,
         status = EXCLUDED.status,
         closes_at = EXCLUDED.closes_at`,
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
          exclusionKeys: question.exclusionKeys ?? [question.id],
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
      await pool.query(
        `INSERT INTO outcomes (id, question_id, name, short_name, price_tenths, color, sort_order, badge, pin, image_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           short_name = EXCLUDED.short_name,
           price_tenths = EXCLUDED.price_tenths,
           color = EXCLUDED.color,
           badge = EXCLUDED.badge,
           image_url = EXCLUDED.image_url`,
        [outcome.id, question.id, outcome.name, outcome.shortName, outcome.priceTenths, outcome.color, index, outcome.badge, outcome.pin, outcome.imageUrl],
      );
      await pool.query(
        `INSERT INTO share_positions (account_id, outcome_id, shares_micro, cost_micro)
         VALUES ($1,$2,$3,0)
         ON CONFLICT (account_id, outcome_id) DO NOTHING`,
        [HOUSE_ID, outcome.id, 2_000_000_000_000],
      );
      const byMinute = new Map<number, number>();
      for (const sample of outcome.history ?? []) {
        const ts = new Date(sample.ts);
        ts.setSeconds(0, 0);
        byMinute.set(ts.getTime(), sample.priceTenths);
      }
      const now = new Date();
      now.setSeconds(0, 0);
      byMinute.set(now.getTime(), outcome.priceTenths);
      const candles = sparseCandles(byMinute);
      await pool.query(
        `INSERT INTO candles (outcome_id, ts, price_tenths)
         SELECT $1, ts, price
         FROM unnest($2::timestamptz[], $3::int[]) AS t(ts, price)
         ON CONFLICT (outcome_id, ts) DO UPDATE SET price_tenths = EXCLUDED.price_tenths`,
        [outcome.id, candles.map(([ms]) => new Date(ms)), candles.map(([, price]) => price)],
      );
      if (outcome.book) {
        await upsertBook(pool, {
          outcomeId: outcome.id,
          venue: question.source,
          tokenId: outcome.tokenId ?? outcome.marketTicker ?? null,
          bids: outcome.book.bids,
          asks: outcome.book.asks,
          mid: outcome.priceTenths,
        });
      }
    }
      written += 1;
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
    }
  }
  return written;
}

export async function pruneStaleCatalog(pool: Pool, keepIds: string[]) {
  await pool.query(
    `UPDATE questions SET status = 'closed'
     WHERE status IN ('open', 'live') AND closes_at IS NOT NULL AND closes_at < now()`,
  );
  if (keepIds.length === 0) return;
  await pool.query(
    `DELETE FROM questions q
     WHERE q.source IN ('polymarket', 'kalshi', 'catalog')
       AND NOT (q.id = ANY($2::text[]))
       AND NOT EXISTS (
         SELECT 1 FROM share_positions s
         JOIN outcomes o ON o.id = s.outcome_id
         WHERE o.question_id = q.id AND s.account_id <> $1 AND s.shares_micro > 0
       )
       AND NOT EXISTS (
         SELECT 1 FROM combo_positions c
         WHERE c.status IN ('open', 'executed') AND c.legs::text LIKE '%' || q.id || '%'
       )
       AND NOT EXISTS (
         SELECT 1 FROM orders r WHERE r.question_id = q.id AND r.status = 'open'
       )`,
    [HOUSE_ID, keepIds],
  );
}

export async function upsertCandle(pool: Pool, outcomeId: string, priceTenths: number, at = new Date()) {
  const ts = new Date(at);
  ts.setSeconds(0, 0);
  await pool.query(
    `INSERT INTO candles (outcome_id, ts, price_tenths) VALUES ($1, $2, $3)
     ON CONFLICT (outcome_id, ts) DO UPDATE SET price_tenths = EXCLUDED.price_tenths`,
    [outcomeId, ts, priceTenths],
  );
  await pool.query(`UPDATE outcomes SET price_tenths = $2 WHERE id = $1`, [outcomeId, priceTenths]);
}

export async function upsertBook(
  pool: { query: Pool["query"] },
  input: {
    outcomeId: string;
    venue: string;
    tokenId: string | null;
    bids: { price: number; qty: number }[];
    asks: { price: number; qty: number }[];
    mid: number | null;
  },
) {
  await pool.query(
    `INSERT INTO book_snapshots (outcome_id, venue, token_id, captured_at, bids, asks, mid_tenths)
     VALUES ($1,$2,$3,now(),$4::jsonb,$5::jsonb,$6)
     ON CONFLICT (outcome_id) DO UPDATE SET
       venue = EXCLUDED.venue,
       token_id = COALESCE(EXCLUDED.token_id, book_snapshots.token_id),
       captured_at = now(),
       bids = EXCLUDED.bids,
       asks = EXCLUDED.asks,
       mid_tenths = EXCLUDED.mid_tenths`,
    [input.outcomeId, input.venue, input.tokenId, JSON.stringify(input.bids.slice(0, 24)), JSON.stringify(input.asks.slice(0, 24)), input.mid],
  );
}

export async function insertVenueTrade(
  pool: Pool,
  input: {
    id: string;
    outcomeId: string;
    venue: string;
    side?: string;
    priceTenths: number;
    sizeMicro: number;
    ts: Date;
  },
) {
  await pool.query(
    `INSERT INTO venue_trades (id, outcome_id, venue, side, price_tenths, size_micro, ts)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (id) DO NOTHING`,
    [input.id, input.outcomeId, input.venue, input.side ?? null, input.priceTenths, input.sizeMicro, input.ts],
  );
}
