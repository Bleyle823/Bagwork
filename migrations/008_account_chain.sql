-- Join Substreams vault events to the Reown wallet on accounts.address.

INSERT INTO account_identities (id, account_id, provider, subject)
SELECT gen_random_uuid(), a.id, 'wallet', a.address
FROM accounts a
WHERE a.id <> '00000000-0000-4000-8000-0000000000a1'
  AND a.address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'
  AND NOT EXISTS (
    SELECT 1 FROM account_identities i
    WHERE i.provider = 'wallet' AND i.subject = a.address
  );

-- Chain stake is the net cost. The saved bet is that cost plus the indexed fee.
UPDATE combo_positions c
SET
  stake_micro = (l.stake + l.fee)::bigint,
  fee_micro = l.fee::bigint
FROM substreams.vault_locks l
WHERE c.lock_signature = l.signature
  AND c.user_cost_micro = l.stake::bigint
  AND (
    c.stake_micro IS DISTINCT FROM (l.stake + l.fee)::bigint
    OR c.fee_micro IS DISTINCT FROM l.fee::bigint
  );

CREATE OR REPLACE VIEW public.account_chain_locks
WITH (security_invoker = true) AS
SELECT
  a.id AS account_id,
  l.signature,
  l.slot,
  l.taker_owner,
  l.stake::bigint AS stake_micro,
  l.collateral::bigint AS collateral_micro,
  l.fee::bigint AS fee_micro,
  (l.stake + l.fee)::bigint AS bet_micro,
  (l.stake + l.collateral)::bigint AS payout_micro,
  EXISTS (
    SELECT 1 FROM public.combo_positions c WHERE c.lock_signature = l.signature
  ) AS in_book
FROM substreams.vault_locks l
JOIN public.accounts a ON a.address = l.taker_owner;

CREATE OR REPLACE VIEW public.account_chain_cash_outs
WITH (security_invoker = true) AS
SELECT
  a.id AS account_id,
  o.signature,
  o.slot,
  o.taker_owner,
  o.stake::bigint AS stake_micro,
  o.payout::bigint AS payout_micro,
  o.bid::bigint AS bid_micro
FROM substreams.vault_cash_outs o
JOIN public.accounts a ON a.address = o.taker_owner;

CREATE OR REPLACE VIEW public.account_chain_stats
WITH (security_invoker = true) AS
SELECT
  a.id AS account_id,
  s.wallet,
  s.volume_micro::bigint AS volume_micro,
  s.fees_paid_micro::bigint AS fees_paid_micro,
  s.realized_pnl_micro::bigint AS realized_pnl_micro,
  s.trade_count::integer AS trade_count,
  s.last_slot
FROM substreams.trader_stats s
JOIN public.accounts a ON a.address = s.wallet;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bagwork_app') THEN
    GRANT SELECT ON public.account_chain_locks, public.account_chain_cash_outs, public.account_chain_stats TO bagwork_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    GRANT SELECT ON public.account_chain_locks, public.account_chain_cash_outs, public.account_chain_stats TO anon, authenticated;
  END IF;
END $$;
