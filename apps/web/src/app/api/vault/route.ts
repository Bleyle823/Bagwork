import { NextResponse } from "next/server";
import { chainStatus, readVault } from "@/lib/chain";
import { pool, ready } from "@/lib/db";
import { HOUSE_ID } from "@/lib/catalog";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: { code: "UNAUTHORIZED" } }, { status: 401 });
  await ready();
  const cash = await pool.query(`SELECT cash_micro, address FROM accounts WHERE id = $1`, [session.accountId]);
  const locked = await pool.query(
    `SELECT COALESCE(SUM(stake_micro), 0) AS locked FROM combo_positions WHERE account_id = $1 AND status IN ('open', 'executed')`,
    [session.accountId],
  );
  const house = await pool.query(`SELECT cash_micro FROM accounts WHERE id = $1`, [HOUSE_ID]);
  const vault = await readVault(String(cash.rows[0]?.address ?? "")).catch(() => null);
  const chain = chainStatus();
  const free = vault?.free ?? (chain.ready ? 0 : Number(cash.rows[0]?.cash_micro ?? 0));
  const lockedMicro = vault?.locked ?? Number(locked.rows[0]?.locked ?? 0);
  const gross = vault?.gross ?? free + lockedMicro;
  return NextResponse.json({
    data: {
      gross: gross / 1_000_000,
      locked: lockedMicro / 1_000_000,
      free: free / 1_000_000,
      house_free: Number(house.rows[0]?.cash_micro ?? 0) / 1_000_000,
      cluster: chain.cluster,
      program: chain.program,
      mode: chain.mode,
      publicRpc: chain.publicRpc,
    },
  });
}
