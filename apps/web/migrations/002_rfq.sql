-- Totalis-shaped quote requests, quotes, and on-chain operation log.

CREATE TABLE IF NOT EXISTS quote_requests (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  book_seq integer NOT NULL DEFAULT 0,
  status text NOT NULL,
  bet_micro bigint NOT NULL,
  fee_micro bigint NOT NULL,
  user_cost_micro bigint NOT NULL,
  expires_at timestamptz NOT NULL,
  legs jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quotes (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES quote_requests(id) ON DELETE CASCADE,
  maker_name text NOT NULL,
  payout_odds numeric NOT NULL,
  user_cost_micro bigint NOT NULL,
  payout_micro bigint NOT NULL,
  book_seq integer NOT NULL,
  status text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chain_ops (
  id uuid PRIMARY KEY,
  rfq_id uuid,
  account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  instruction text NOT NULL,
  signature text,
  cluster text NOT NULL DEFAULT 'devnet',
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE combo_positions ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE combo_positions ADD COLUMN IF NOT EXISTS quote_id uuid;
ALTER TABLE combo_positions ADD COLUMN IF NOT EXISTS user_cost_micro bigint;
ALTER TABLE combo_positions ADD COLUMN IF NOT EXISTS lock_signature text;
ALTER TABLE combo_positions ADD COLUMN IF NOT EXISTS settle_signature text;

CREATE INDEX IF NOT EXISTS quote_requests_account_idx ON quote_requests (account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS quotes_request_idx ON quotes (request_id, book_seq);
CREATE INDEX IF NOT EXISTS chain_ops_rfq_idx ON chain_ops (rfq_id, created_at DESC);
