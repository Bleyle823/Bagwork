-- Account identities (Reown wallet / Google / email) and drop legacy privy column.

CREATE TABLE IF NOT EXISTS account_identities (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('wallet', 'google', 'email')),
  subject text NOT NULL,
  email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, subject)
);

CREATE INDEX IF NOT EXISTS account_identities_account_idx ON account_identities (account_id);

ALTER TABLE accounts DROP COLUMN IF EXISTS privy_user_id;
ALTER TABLE accounts DROP COLUMN IF EXISTS trading_enabled;