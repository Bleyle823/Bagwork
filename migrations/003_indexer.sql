-- Venue books, tape, chain confirmations, P&L rollups. Idempotent.

CREATE SCHEMA IF NOT EXISTS substreams;

CREATE TABLE IF NOT EXISTS book_snapshots (
  outcome_id text PRIMARY KEY REFERENCES outcomes(id) ON DELETE CASCADE,
  venue text NOT NULL,
  token_id text,
  captured_at timestamptz NOT NULL DEFAULT now(),
  bids jsonb NOT NULL DEFAULT '[]'::jsonb,
  asks jsonb NOT NULL DEFAULT '[]'::jsonb,
  mid_tenths integer
);

CREATE TABLE IF NOT EXISTS venue_trades (
  id text PRIMARY KEY,
  outcome_id text NOT NULL REFERENCES outcomes(id) ON DELETE CASCADE,
  venue text NOT NULL,
  side text,
  price_tenths integer NOT NULL,
  size_micro bigint NOT NULL DEFAULT 0,
  ts timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS chain_events (
  signature text PRIMARY KEY,
  slot bigint,
  program_id text NOT NULL,
  instruction text NOT NULL DEFAULT '',
  accounts jsonb,
  err text,
  cluster text NOT NULL DEFAULT 'devnet',
  block_time timestamptz,
  ingested_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pnl_daily (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day date NOT NULL,
  realized_micro bigint NOT NULL DEFAULT 0,
  volume_micro bigint NOT NULL DEFAULT 0,
  buys integer NOT NULL DEFAULT 0,
  sells integer NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, day)
);

CREATE TABLE IF NOT EXISTS indexer_cursors (
  name text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE combo_positions ADD COLUMN IF NOT EXISTS settled_payout_micro bigint;

CREATE INDEX IF NOT EXISTS candles_outcome_ts_idx ON candles (outcome_id, ts DESC);
CREATE INDEX IF NOT EXISTS fills_account_created_idx ON fills (account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS fills_question_created_idx ON fills (question_id, created_at DESC);
CREATE INDEX IF NOT EXISTS fills_outcome_created_idx ON fills (outcome_id, created_at DESC);
CREATE INDEX IF NOT EXISTS venue_trades_outcome_ts_idx ON venue_trades (outcome_id, ts DESC);
CREATE INDEX IF NOT EXISTS chain_events_program_slot_idx ON chain_events (program_id, slot DESC);
CREATE INDEX IF NOT EXISTS chain_ops_signature_idx ON chain_ops (signature);
CREATE INDEX IF NOT EXISTS combo_status_idx ON combo_positions (status, created_at DESC);
CREATE INDEX IF NOT EXISTS pnl_daily_day_idx ON pnl_daily (day DESC);

CREATE OR REPLACE VIEW trader_stats AS
SELECT
  a.id,
  a.display_name,
  COALESCE(f.realized_micro, 0) + COALESCE(c.combo_pnl, 0) AS realized_micro,
  COALESCE(u.unrealized_micro, 0) AS unrealized_micro,
  COALESCE(f.realized_micro, 0) + COALESCE(c.combo_pnl, 0) + COALESCE(u.unrealized_micro, 0) AS pnl_micro,
  COALESCE(f.volume_micro, 0) + COALESCE(c.combo_volume, 0) AS volume_micro,
  COALESCE(f.buys, 0) AS buys,
  COALESCE(f.sells, 0) AS sells,
  COALESCE(c.combo_count, 0) AS combos
FROM accounts a
LEFT JOIN LATERAL (
  SELECT
    COALESCE(SUM(CASE WHEN side = 'sell' THEN notional_micro ELSE -notional_micro END), 0) AS realized_micro,
    COALESCE(SUM(notional_micro), 0) AS volume_micro,
    COUNT(*) FILTER (WHERE side = 'buy')::int AS buys,
    COUNT(*) FILTER (WHERE side = 'sell')::int AS sells
  FROM fills
  WHERE account_id = a.id
) f ON true
LEFT JOIN LATERAL (
  SELECT
    COALESCE(SUM(shares_micro * o.price_tenths / 1000), 0) AS unrealized_micro
  FROM share_positions sp
  JOIN outcomes o ON o.id = sp.outcome_id
  WHERE sp.account_id = a.id
) u ON true
LEFT JOIN LATERAL (
  SELECT
    COUNT(*)::int AS combo_count,
    COALESCE(SUM(stake_micro), 0) AS combo_volume,
    COALESCE(SUM(
      CASE
        WHEN status IN ('settled', 'cancelled', 'void')
          THEN COALESCE(settled_payout_micro, 0) - COALESCE(user_cost_micro, stake_micro)
        ELSE 0
      END
    ), 0) AS combo_pnl
  FROM combo_positions
  WHERE account_id = a.id
) c ON true
WHERE a.id <> '00000000-0000-4000-8000-0000000000a1';
