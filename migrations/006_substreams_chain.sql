create schema if not exists substreams;

create table if not exists substreams.vault_opens (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  owner text not null,
  usdc_mint text not null,
  vault text not null,
  token_account text not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.vault_faucets (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  owner text not null,
  vault text not null,
  token_account text not null,
  amount numeric(20, 0) not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.vault_deposits (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  owner text not null,
  vault text not null,
  source text not null,
  amount numeric(20, 0) not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.vault_withdraws (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  owner text not null,
  vault text not null,
  destination text not null,
  amount numeric(20, 0) not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.vault_locks (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  taker_owner text not null,
  taker_vault text not null,
  maker_vault text not null,
  fee_vault text not null,
  stake numeric(20, 0) not null,
  collateral numeric(20, 0) not null,
  fee numeric(20, 0) not null,
  status text not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.vault_cash_outs (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  taker_owner text not null,
  taker_vault text not null,
  maker_vault text not null,
  fee_vault text not null,
  stake numeric(20, 0) not null,
  payout numeric(20, 0) not null,
  bid numeric(20, 0) not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.vault_settles (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  authority text not null,
  taker_vault text not null,
  maker_vault text not null,
  fee_vault text not null,
  outcome integer not null,
  stake numeric(20, 0) not null,
  payout numeric(20, 0) not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.market_initializes (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  authority text not null,
  market text not null,
  book text not null,
  usdc_mint text not null,
  vault text not null,
  market_id_hex text not null,
  outcome_count integer not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.market_open_traders (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  owner text not null,
  market text not null,
  trader text not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.market_deposits (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  owner text not null,
  market text not null,
  trader text not null,
  amount numeric(20, 0) not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.market_withdraws (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  owner text not null,
  market text not null,
  trader text not null,
  amount numeric(20, 0) not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.market_orders (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  owner text not null,
  market text not null,
  book text not null,
  trader text not null,
  outcome_index integer not null,
  side integer not null,
  price_tenths integer not null,
  qty numeric(20, 0) not null,
  locked_cash numeric(20, 0) not null,
  status text not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.market_matches (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  market text not null,
  book text not null,
  bid_trader text not null,
  ask_trader text not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.market_mint_sets (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  owner text not null,
  market text not null,
  trader text not null,
  qty numeric(20, 0) not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.market_resolves (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  authority text not null,
  market text not null,
  winner integer not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.market_redeems (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  owner text not null,
  market text not null,
  trader text not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.combo_open_vaults (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  owner text not null,
  vault text not null,
  cash_account text not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.combo_funds (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  owner text not null,
  cash_account text not null,
  vault text not null,
  amount numeric(20, 0) not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.combo_opens (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  taker text not null,
  taker_cash text not null,
  maker_owner text not null,
  maker_vault text not null,
  combo text not null,
  nonce bigint not null,
  stake numeric(20, 0) not null,
  payout numeric(20, 0) not null,
  leg_count integer not null,
  status text not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.combo_legs (
  combo text not null,
  leg_index integer not null,
  signature text not null,
  market text not null,
  outcome_index integer not null,
  slot bigint not null,
  primary key (combo, leg_index)
);

create table if not exists substreams.combo_settles (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  combo text not null,
  maker_vault text not null,
  taker_cash text not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.failed_instructions (
  signature text not null,
  instruction_index integer not null,
  slot bigint not null,
  program text not null,
  instruction_name text not null,
  error_text text not null,
  primary key (signature, instruction_index)
);

create table if not exists substreams.vault_balances (
  vault text primary key,
  owner text,
  token_account text,
  usdc_mint text,
  gross_micro numeric(20, 0) not null default 0,
  locked_micro numeric(20, 0) not null default 0,
  faucet_taken_micro numeric(20, 0) not null default 0,
  last_slot bigint
);

create table if not exists substreams.market_cash (
  trader text primary key,
  owner text,
  market text,
  cash_micro numeric(20, 0) not null default 0,
  last_slot bigint
);

create table if not exists substreams.markets (
  market text primary key,
  authority text,
  book text,
  usdc_mint text,
  vault text,
  market_id_hex text,
  outcome_count integer,
  resolved boolean,
  winner integer,
  last_slot bigint
);

create table if not exists substreams.combo_cash (
  cash_account text primary key,
  owner text,
  cash_micro numeric(20, 0) not null default 0,
  last_slot bigint
);

create table if not exists substreams.combo_vaults (
  vault text primary key,
  owner text,
  cash_micro numeric(20, 0) not null default 0,
  last_slot bigint
);

create table if not exists substreams.combo_positions (
  combo text primary key,
  taker text,
  maker_owner text,
  maker_vault text,
  stake numeric(20, 0),
  payout numeric(20, 0),
  leg_count integer,
  status text,
  last_slot bigint
);

create table if not exists substreams.trader_stats (
  wallet text primary key,
  volume_micro numeric(20, 0) not null default 0,
  fees_paid_micro numeric(20, 0) not null default 0,
  realized_pnl_micro numeric(20, 0) not null default 0,
  trade_count bigint not null default 0,
  last_slot bigint
);

create table if not exists substreams.platform_stats (
  id text primary key,
  instruction_count bigint not null default 0,
  failed_count bigint not null default 0,
  fees_micro numeric(20, 0) not null default 0,
  volume_micro numeric(20, 0) not null default 0,
  last_slot bigint
);

create table if not exists substreams.indexer_checkpoint (
  id text primary key,
  last_slot bigint
);

create index if not exists vault_locks_taker_idx on substreams.vault_locks (taker_owner);
create index if not exists market_orders_owner_idx on substreams.market_orders (owner, market);
create index if not exists combo_positions_taker_idx on substreams.combo_positions (taker);
create index if not exists failed_instructions_slot_idx on substreams.failed_instructions (slot);
create index if not exists vault_balances_owner_idx on substreams.vault_balances (owner);
create index if not exists trader_stats_pnl_idx on substreams.trader_stats (realized_pnl_micro desc);
create index if not exists markets_resolved_idx on substreams.markets (resolved, last_slot);


-- Serving views. Chain data is public. Writes stay with substreams_sink.
-- The login role is created outside git so its password is not committed.
-- Grants run only when the sink role exists (skip on plain local Postgres).

do $$
declare
  table_name text;
  sink_role boolean;
begin
  select exists (select 1 from pg_roles where rolname = 'substreams_sink') into sink_role;
  if not sink_role then
    return;
  end if;
  grant usage on schema substreams to anon, authenticated, substreams_sink;
  grant create on schema substreams to substreams_sink;
  grant select on all tables in schema substreams to anon, authenticated;
  grant all privileges on all tables in schema substreams to substreams_sink;
  alter default privileges in schema substreams grant select on tables to anon, authenticated;
  alter default privileges in schema substreams grant all on tables to substreams_sink;
  foreach table_name in array array[
    'vault_opens','vault_faucets','vault_deposits','vault_withdraws','vault_locks','vault_cash_outs','vault_settles',
    'market_initializes','market_open_traders','market_deposits','market_withdraws','market_orders','market_matches',
    'market_mint_sets','market_resolves','market_redeems','combo_open_vaults','combo_funds','combo_opens','combo_legs',
    'combo_settles','failed_instructions','vault_balances','market_cash','markets','combo_cash','combo_vaults',
    'combo_positions','trader_stats','platform_stats','indexer_checkpoint'
  ]
  loop
    execute format('alter table substreams.%I enable row level security', table_name);
    execute format('drop policy if exists sink_write on substreams.%I', table_name);
    execute format('create policy sink_write on substreams.%I for all to substreams_sink using (true) with check (true)', table_name);
    execute format('drop policy if exists public_read on substreams.%I', table_name);
    execute format('create policy public_read on substreams.%I for select to anon, authenticated using (true)', table_name);
  end loop;
end $$;

create or replace view public.chain_vault_balances
with (security_invoker = true) as
select
  vault,
  owner,
  token_account,
  usdc_mint,
  gross_micro,
  locked_micro,
  greatest(gross_micro - locked_micro, 0) as free_micro,
  faucet_taken_micro,
  last_slot
from substreams.vault_balances;

create or replace view public.chain_market_cash
with (security_invoker = true) as
select trader, owner, market, cash_micro, last_slot
from substreams.market_cash;

create or replace view public.chain_open_orders
with (security_invoker = true) as
select signature, instruction_index, slot, owner, market, trader, outcome_index, side, price_tenths, qty, locked_cash, status
from substreams.market_orders
where status = 'open';

create or replace view public.chain_markets
with (security_invoker = true) as
select market, authority, market_id_hex, outcome_count, resolved, winner, last_slot
from substreams.markets;

create or replace view public.chain_combo_positions
with (security_invoker = true) as
select combo, taker, maker_owner, maker_vault, stake, payout, leg_count, status, last_slot
from substreams.combo_positions;

create or replace view public.chain_leaderboard
with (security_invoker = true) as
select wallet, volume_micro, fees_paid_micro, realized_pnl_micro, trade_count, last_slot
from substreams.trader_stats;

create or replace view public.chain_platform_stats
with (security_invoker = true) as
select id, instruction_count, failed_count, fees_micro, volume_micro, last_slot
from substreams.platform_stats;

create or replace view public.chain_failures
with (security_invoker = true) as
select signature, instruction_index, slot, program, instruction_name, error_text
from substreams.failed_instructions;

create or replace view public.chain_checkpoint
with (security_invoker = true) as
select id, last_slot
from substreams.indexer_checkpoint;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant select on
      public.chain_vault_balances,
      public.chain_market_cash,
      public.chain_open_orders,
      public.chain_markets,
      public.chain_combo_positions,
      public.chain_leaderboard,
      public.chain_platform_stats,
      public.chain_failures,
      public.chain_checkpoint
    to anon, authenticated;
  end if;
end $$;
