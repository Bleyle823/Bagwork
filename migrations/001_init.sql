-- Bagwork book. Idempotent: safe on Neon and on a fresh Cursor Postgres.

CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY,
  address text UNIQUE NOT NULL,
  display_name text NOT NULL,
  cash_micro bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days')
);

CREATE TABLE IF NOT EXISTS questions (
  id text PRIMARY KEY,
  slug text UNIQUE NOT NULL,
  title text NOT NULL,
  category text NOT NULL,
  subcategory text NOT NULL DEFAULT '',
  kind text NOT NULL,
  status text NOT NULL,
  closes_at timestamptz,
  volume_micro bigint NOT NULL DEFAULT 0,
  rewards boolean NOT NULL DEFAULT false,
  frequency text NOT NULL DEFAULT 'match',
  featured boolean NOT NULL DEFAULT false,
  blurb text,
  live jsonb,
  meta jsonb
);

CREATE TABLE IF NOT EXISTS outcomes (
  id text PRIMARY KEY,
  question_id text NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  name text NOT NULL,
  short_name text NOT NULL DEFAULT '',
  price_tenths integer NOT NULL,
  color text NOT NULL DEFAULT '#888888',
  sort_order integer NOT NULL,
  badge text NOT NULL DEFAULT '',
  pin boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS candles (
  outcome_id text NOT NULL REFERENCES outcomes(id) ON DELETE CASCADE,
  ts timestamptz NOT NULL,
  price_tenths integer NOT NULL,
  PRIMARY KEY (outcome_id, ts)
);

CREATE TABLE IF NOT EXISTS fills (
  id uuid PRIMARY KEY,
  account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  question_id text NOT NULL,
  outcome_id text NOT NULL,
  side text NOT NULL,
  price_tenths integer NOT NULL,
  shares_micro bigint NOT NULL,
  notional_micro bigint NOT NULL,
  taker_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS share_positions (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  outcome_id text NOT NULL REFERENCES outcomes(id) ON DELETE CASCADE,
  shares_micro bigint NOT NULL,
  cost_micro bigint NOT NULL,
  PRIMARY KEY (account_id, outcome_id)
);

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  question_id text NOT NULL,
  outcome_id text NOT NULL,
  side text NOT NULL,
  price_tenths integer NOT NULL,
  qty_micro bigint NOT NULL,
  remaining_micro bigint NOT NULL,
  reserved_micro bigint NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS combo_positions (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  stake_micro bigint NOT NULL,
  payout_micro bigint NOT NULL,
  fee_micro bigint NOT NULL,
  multiplier numeric NOT NULL,
  status text NOT NULL,
  legs jsonb NOT NULL,
  maker_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS leaderboard (
  id text PRIMARY KEY,
  display_name text NOT NULL,
  pnl_micro bigint NOT NULL,
  volume_micro bigint NOT NULL,
  period text NOT NULL
);

ALTER TABLE questions ADD COLUMN IF NOT EXISTS meta jsonb;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS blurb text;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS live jsonb;
ALTER TABLE outcomes ADD COLUMN IF NOT EXISTS pin boolean NOT NULL DEFAULT false;
ALTER TABLE outcomes ADD COLUMN IF NOT EXISTS short_name text NOT NULL DEFAULT '';
ALTER TABLE outcomes ADD COLUMN IF NOT EXISTS badge text NOT NULL DEFAULT '';
ALTER TABLE fills ADD COLUMN IF NOT EXISTS taker_name text;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS expires_at timestamptz;
UPDATE sessions SET expires_at = created_at + interval '30 days' WHERE expires_at IS NULL;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS external_id text;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS meta jsonb;
ALTER TABLE outcomes ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS privy_user_id text;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS trading_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS follows (
  follower_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  followed_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followed_name)
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'outcomes' AND column_name = 'price_cents'
  ) THEN
    ALTER TABLE outcomes RENAME COLUMN price_cents TO price_tenths;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'candles' AND column_name = 'price_cents'
  ) THEN
    ALTER TABLE candles RENAME COLUMN price_cents TO price_tenths;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'fills' AND column_name = 'price_cents'
  ) THEN
    ALTER TABLE fills RENAME COLUMN price_cents TO price_tenths;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS questions_category_idx ON questions (category, status);
CREATE INDEX IF NOT EXISTS outcomes_question_idx ON outcomes (question_id, sort_order);
CREATE INDEX IF NOT EXISTS fills_created_idx ON fills (created_at DESC);
CREATE INDEX IF NOT EXISTS orders_question_idx ON orders (question_id, status);
CREATE INDEX IF NOT EXISTS combo_account_idx ON combo_positions (account_id, created_at DESC);
