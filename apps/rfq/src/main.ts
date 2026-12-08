import "./env.js";
import pg from "pg";
import { quoteCombo, type QuoteLeg } from "@bagwork/engine";
import { ensureKeelFunded, keelKeypair, loadPayer, readVault, vaultPda } from "./vault.js";

const pollMs = Number(process.env.KEEL_POLL_MS ?? 400);

async function quoteOpen(pool: pg.Pool) {
  const keel = keelKeypair();
  const makerAddress = keel.publicKey.toBase58();
  const vault = await readVault(keel.publicKey);
  if (!vault) {
    console.error("keel vault missing");
    return 0;
  }
  const open = await pool.query(
    `SELECT * FROM quote_requests WHERE status = 'open' AND expires_at > now() ORDER BY created_at ASC LIMIT 20`,
  );
  let filled = 0;
  for (const row of open.rows) {
    const legs = row.legs as QuoteLeg[];
    const stake = Number(row.bet_micro);
    let quoted;
    try {
      quoted = quoteCombo(legs, stake);
    } catch (error) {
      await pool.query(`UPDATE quote_requests SET status = 'declined' WHERE id = $1 AND status = 'open'`, [row.id]);
      console.error("keel decline", error instanceof Error ? error.message : error);
      continue;
    }
    const best = quoted.quotes[0];
    if (!best || quoted.quotes.length === 0) {
      await pool.query(`UPDATE quote_requests SET status = 'declined' WHERE id = $1 AND status = 'open'`, [row.id]);
      continue;
    }
    const collateral = best.payoutMicro - quoted.userCostMicro;
    if (vault.free < collateral) {
      await pool.query(`UPDATE quote_requests SET status = 'declined' WHERE id = $1 AND status = 'open'`, [row.id]);
      console.log(`keel skip ${row.id}: need ${collateral} free ${vault.free}`);
      continue;
    }
    const claimed = await pool.query(`UPDATE quote_requests SET status = 'quoted', book_seq = $2 WHERE id = $1 AND status = 'open' RETURNING id`, [
      row.id,
      quoted.quotes.length,
    ]);
    if (!claimed.rows[0]) continue;
    for (const [index, maker] of quoted.quotes.entries()) {
      await pool.query(
        `INSERT INTO quotes (id, request_id, maker_name, payout_odds, user_cost_micro, payout_micro, book_seq, status, expires_at, maker_address)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, 'pending', now() + interval '15 seconds', $7)`,
        [row.id, maker.maker, maker.multiplier, maker.userCostMicro, maker.payoutMicro, index + 1, makerAddress],
      );
    }
    filled += 1;
    console.log(`keel quoted ${row.id} payout ${best.payoutMicro} vault ${vaultPda(keel.publicKey).toBase58()}`);
  }
  return filled;
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing");
  const funded = await ensureKeelFunded();
  console.log(`keel online ${funded.owner} free ${funded.balances?.free ?? 0} pda ${funded.vault}`);
  const payer = loadPayer();
  if (process.env.SOLANA_RPC_URL?.includes("api.devnet.solana.com") || !process.env.SOLANA_RPC_URL) {
    console.warn("keel is on public api.devnet.solana.com — set SOLANA_RPC_URL to Helius/OrbitFlare before the demo");
  }
  void payer;
  const url = new URL(process.env.DATABASE_URL);
  const hosted = url.hostname.endsWith(".supabase.com") || url.hostname.endsWith(".pooler.supabase.com");
  url.searchParams.delete("sslmode");
  url.searchParams.delete("channel_binding");
  const pool = new pg.Pool({
    connectionString: url.toString(),
    max: 2,
    ssl: { rejectUnauthorized: !hosted },
  });
  for (;;) {
    try {
      await quoteOpen(pool);
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
