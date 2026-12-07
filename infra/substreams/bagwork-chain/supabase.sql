-- Serving views. Chain data is public. Writes stay with substreams_sink.
-- The login role is created outside git so its password is not committed.

grant usage on schema substreams to anon, authenticated, substreams_sink;
grant create on schema substreams to substreams_sink;
grant select on all tables in schema substreams to anon, authenticated;
grant all privileges on all tables in schema substreams to substreams_sink;
alter default privileges in schema substreams grant select on tables to anon, authenticated;
alter default privileges in schema substreams grant all on tables to substreams_sink;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'vault_opens','vault_faucets','vault_deposits','vault_withdraws','vault_locks','vault_cash_outs','vault_settles',
    'market_initializes','market_open_traders','market_deposits','market_withdraws','market_orders','market_matches',
    'market_mint_sets','market_resolves','market_redeems','combo_open_vaults','combo_funds','combo_opens','combo_legs',
    'combo_settles','failed_instructions','vault_balances','market_cash','markets','combo_cash','combo_vaults',
    'combo_positions','trader_stats','platform_stats','indexer_checkpoint','cursors','substreams_history'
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
