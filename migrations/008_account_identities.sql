-- Reown wallet / Google / email identities. Does not drop legacy account columns.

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
