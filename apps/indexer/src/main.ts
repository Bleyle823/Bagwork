import pg from "pg";
import { loadVenues } from "@bagwork/venues";

const intervalMs = Number(process.env.INDEX_INTERVAL_MS ?? 60_000);
const once = process.env.INDEX_ONCE === "1";

async function persist(questions: Awaited<ReturnType<typeof loadVenues>>) {
  if (!process.env.DATABASE_URL) return 0;
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  let written = 0;
  try {
    for (const question of questions) {
      await pool.query(
        `INSERT INTO questions (id, slug, title, category, subcategory, kind, status, closes_at, volume_micro, rewards, frequency, featured, image_url, source, external_id, meta)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,false,$10,$11,$12,$13,$14,$15::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           volume_micro = GREATEST(questions.volume_micro, EXCLUDED.volume_micro),
           meta = EXCLUDED.meta,
           image_url = EXCLUDED.image_url`,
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
        await pool.query(
          `INSERT INTO outcomes (id, question_id, name, short_name, price_tenths, color, sort_order, badge, pin, image_url)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT (id) DO UPDATE SET price_tenths = EXCLUDED.price_tenths, image_url = EXCLUDED.image_url`,
          [outcome.id, question.id, outcome.name, outcome.shortName, outcome.priceTenths, outcome.color, index, outcome.badge, outcome.pin, outcome.imageUrl],
        );
        await pool.query(
          `INSERT INTO candles (outcome_id, ts, price_tenths) VALUES ($1, date_trunc('minute', now()), $2)
           ON CONFLICT (outcome_id, ts) DO UPDATE SET price_tenths = EXCLUDED.price_tenths`,
          [outcome.id, outcome.priceTenths],
        );
        for (const sample of outcome.history ?? []) {
          await pool.query(
            `INSERT INTO candles (outcome_id, ts, price_tenths) VALUES ($1, $2, $3)
             ON CONFLICT (outcome_id, ts) DO UPDATE SET price_tenths = EXCLUDED.price_tenths`,
            [outcome.id, new Date(sample.ts), sample.priceTenths],
          );
        }
      }
      written += 1;
    }
  } finally {
    await pool.end();
  }
  return written;
}

async function tick() {
  const started = Date.now();
  const questions = await loadVenues();
  const stored = await persist(questions).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    return 0;
  });
  console.log(
    JSON.stringify({
      at: new Date().toISOString(),
      questions: questions.length,
      stored,
      ms: Date.now() - started,
    }),
  );
}

console.log("bagwork indexer: Polymarket Gamma and Kalshi public markets");
await tick();
if (!once) {
  setInterval(() => {
    tick().catch((error) => console.error(error));
  }, intervalMs);
}
