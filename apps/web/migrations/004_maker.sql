-- Keel bot identity on quotes and combo locks.

ALTER TABLE quotes ADD COLUMN IF NOT EXISTS maker_address text;
ALTER TABLE combo_positions ADD COLUMN IF NOT EXISTS maker_address text;

CREATE INDEX IF NOT EXISTS quote_requests_open_idx ON quote_requests (status, created_at) WHERE status = 'open';
