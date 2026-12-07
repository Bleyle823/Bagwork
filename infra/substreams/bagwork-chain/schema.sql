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

create table if not exists substreams.cursors (
  id text not null constraint cursors_pk primary key,
  cursor text,
  block_num bigint,
  block_id text
);

create table if not exists substreams.substreams_history (
  id serial primary key,
  op char,
  table_name text,
  pk text,
  prev_value text,
  block_num bigint
);

create index if not exists vault_locks_taker_idx on substreams.vault_locks (taker_owner);
create index if not exists market_orders_owner_idx on substreams.market_orders (owner, market);
create index if not exists combo_positions_taker_idx on substreams.combo_positions (taker);
create index if not exists failed_instructions_slot_idx on substreams.failed_instructions (slot);
create index if not exists vault_balances_owner_idx on substreams.vault_balances (owner);
create index if not exists trader_stats_pnl_idx on substreams.trader_stats (realized_pnl_micro desc);
create index if not exists markets_resolved_idx on substreams.markets (resolved, last_slot);
