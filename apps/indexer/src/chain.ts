import { Connection, PublicKey } from "@solana/web3.js";
import type { Pool } from "pg";
import { cursor, setCursor } from "./db.js";

const PROGRAMS = [
  ["vault", process.env.NEXT_PUBLIC_VAULT_PROGRAM ?? "GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv"],
  ["markets", process.env.NEXT_PUBLIC_MARKETS_PROGRAM ?? "GHdTxQepFjVLxztDxJtaVAmaygtmafZ9KzrJ5RfDk6A7"],
  ["combo", process.env.NEXT_PUBLIC_COMBO_PROGRAM ?? "6w31dMzEYoqeMFSbFdBrfHbNArwUZPCYQjKLaPAfdhJa"],
] as const;

export async function indexChain(pool: Pool) {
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
  return stored;
}
