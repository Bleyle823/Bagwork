import { Connection, PublicKey } from "@solana/web3.js";
import type { Pool } from "pg";
import { cursor, setCursor } from "./db.js";

const PROGRAMS = [
  ["vault", process.env.NEXT_PUBLIC_VAULT_PROGRAM ?? "GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv"],
  ["markets", process.env.NEXT_PUBLIC_MARKETS_PROGRAM ?? "GHdTxQepFjVLxztDxJtaVAmaygtmafZ9KzrJ5RfDk6A7"],
  ["combo", process.env.NEXT_PUBLIC_COMBO_PROGRAM ?? "6w31dMzEYoqeMFSbFdBrfHbNArwUZPCYQjKLaPAfdhJa"],
] as const;

const SUBSTREAMS_CONFIRM_SQL = `
  UPDATE chain_ops SET status = 'confirmed'
  WHERE status IN ('submitted', 'paper')
    AND signature IS NOT NULL
    AND signature IN (
      SELECT signature FROM substreams.vault_faucets
      UNION SELECT signature FROM substreams.vault_deposits
      UNION SELECT signature FROM substreams.vault_withdraws
      UNION SELECT signature FROM substreams.vault_locks
      UNION SELECT signature FROM substreams.vault_cash_outs
      UNION SELECT signature FROM substreams.vault_settles
      UNION SELECT signature FROM substreams.combo_opens
      UNION SELECT signature FROM substreams.combo_settles
    )
`;

async function confirmFromSubstreams(pool: Pool) {
  const has = await pool.query(
    `SELECT 1 FROM information_schema.schemata WHERE schema_name = 'substreams' LIMIT 1`,
  );
  if (!has.rows[0]) return 0;
  const result = await pool.query(SUBSTREAMS_CONFIRM_SQL);
  return result.rowCount ?? 0;
}

export async function indexChain(pool: Pool) {
  const fromSubstreams = await confirmFromSubstreams(pool);
  if (process.env.BAGWORK_CHAIN_SOURCE === "substreams") {
    return fromSubstreams;
  }
  const rpc = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
  const connection = new Connection(rpc, "confirmed");
  let stored = 0;
  for (const [name, address] of PROGRAMS) {
    const key = new PublicKey(address);
    const until = await cursor(pool, `chain:${name}`);
    const sigs = await connection.getSignaturesForAddress(key, {
      limit: 40,
      until: until || undefined,
    });
    for (const row of [...sigs].reverse()) {
      await pool.query(
        `INSERT INTO chain_events (signature, slot, program_id, instruction, err, cluster, block_time)
         VALUES ($1,$2,$3,'', $4, 'devnet', $5)
         ON CONFLICT (signature) DO NOTHING`,
        [
          row.signature,
          row.slot,
          address,
          row.err ? JSON.stringify(row.err) : null,
          row.blockTime ? new Date(row.blockTime * 1000) : null,
        ],
      );
      if (row.signature) {
        await pool.query(
          `UPDATE chain_ops SET status = 'confirmed' WHERE signature = $1 AND status IN ('submitted', 'paper')`,
          [row.signature],
        );
        stored += 1;
      }
    }
    if (sigs[0]?.signature) await setCursor(pool, `chain:${name}`, sigs[0].signature);
  }

  await pool.query(
    `UPDATE chain_ops SET status = 'confirmed'
     WHERE signature IS NOT NULL
       AND status IN ('submitted', 'paper')
       AND signature IN (SELECT signature FROM chain_events)`,
  );
  return stored + fromSubstreams;
}
