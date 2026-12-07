use substreams_database_change::pb::sf::substreams::sink::database::v1::DatabaseChanges;
use substreams_database_change::tables::Tables;

use crate::pb::bagwork::chain::v1::Events;

pub fn write(events: Events) -> DatabaseChanges {
    let mut tables = Tables::new();
    let slot = events.slot;
    let slot_s = slot.to_string();

    for row in &events.vault_opens {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "vault_opens", &row.signature, &ix, slot, |event| {
            event.set("owner", row.owner.as_str()).set("usdc_mint", row.usdc_mint.as_str()).set("vault", row.vault.as_str()).set("token_account", row.token_account.as_str());
        });
        touch_vault(&mut tables, &row.vault, &row.owner, &row.token_account, &row.usdc_mint, slot);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.vault_faucets {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "vault_faucets", &row.signature, &ix, slot, |event| {
            event.set("owner", row.owner.as_str()).set("vault", row.vault.as_str()).set("token_account", row.token_account.as_str()).set("amount", row.amount.as_str());
        });
        tables.upsert_row("vault_balances", row.vault.as_str()).set("owner", row.owner.as_str()).add("gross_micro", row.amount.as_str()).add("faucet_taken_micro", row.amount.as_str()).max("last_slot", slot as i64);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.vault_deposits {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "vault_deposits", &row.signature, &ix, slot, |event| {
            event.set("owner", row.owner.as_str()).set("vault", row.vault.as_str()).set("source", row.source.as_str()).set("amount", row.amount.as_str());
        });
        tables.upsert_row("vault_balances", row.vault.as_str()).set("owner", row.owner.as_str()).add("gross_micro", row.amount.as_str()).max("last_slot", slot as i64);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.vault_withdraws {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "vault_withdraws", &row.signature, &ix, slot, |event| {
            event.set("owner", row.owner.as_str()).set("vault", row.vault.as_str()).set("destination", row.destination.as_str()).set("amount", row.amount.as_str());
        });
        tables.upsert_row("vault_balances", row.vault.as_str()).set("owner", row.owner.as_str()).sub("gross_micro", row.amount.as_str()).max("last_slot", slot as i64);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.vault_locks {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "vault_locks", &row.signature, &ix, slot, |event| {
            event
                .set("taker_owner", row.taker_owner.as_str())
                .set("taker_vault", row.taker_vault.as_str())
                .set("maker_vault", row.maker_vault.as_str())
                .set("fee_vault", row.fee_vault.as_str())
                .set("stake", row.stake.as_str())
                .set("collateral", row.collateral.as_str())
                .set("fee", row.fee.as_str())
                .set("status", "open");
        });
        tables.upsert_row("vault_balances", row.taker_vault.as_str()).set("owner", row.taker_owner.as_str()).sub("gross_micro", row.fee.as_str()).add("locked_micro", row.stake.as_str()).max("last_slot", slot as i64);
        tables.upsert_row("vault_balances", row.maker_vault.as_str()).add("locked_micro", row.collateral.as_str()).max("last_slot", slot as i64);
        tables.upsert_row("vault_balances", row.fee_vault.as_str()).add("gross_micro", row.fee.as_str()).max("last_slot", slot as i64);
        bump_stats(&mut tables, &row.taker_owner, &row.stake, row.fee.as_str(), "0", slot);
        add_platform(&mut tables, &slot_s, row.fee.as_str(), &row.stake);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.vault_cash_outs {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "vault_cash_outs", &row.signature, &ix, slot, |event| {
            event
                .set("taker_owner", row.taker_owner.as_str())
                .set("taker_vault", row.taker_vault.as_str())
                .set("maker_vault", row.maker_vault.as_str())
                .set("fee_vault", row.fee_vault.as_str())
                .set("stake", row.stake.as_str())
                .set("payout", row.payout.as_str())
                .set("bid", row.bid.as_str());
        });
        apply_cash_out(&mut tables, row.taker_vault.as_str(), row.maker_vault.as_str(), row.fee_vault.as_str(), row.taker_owner.as_str(), row.stake.as_str(), row.payout.as_str(), row.bid.as_str(), slot);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.vault_settles {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "vault_settles", &row.signature, &ix, slot, |event| {
            event
                .set("authority", row.authority.as_str())
                .set("taker_vault", row.taker_vault.as_str())
                .set("maker_vault", row.maker_vault.as_str())
                .set("fee_vault", row.fee_vault.as_str())
                .set("outcome", row.outcome.to_string())
                .set("stake", row.stake.as_str())
                .set("payout", row.payout.as_str());
        });
        apply_settle(&mut tables, row.taker_vault.as_str(), row.maker_vault.as_str(), row.fee_vault.as_str(), row.outcome, row.stake.as_str(), row.payout.as_str(), slot);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.market_initializes {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "market_initializes", &row.signature, &ix, slot, |event| {
            event
                .set("authority", row.authority.as_str())
                .set("market", row.market.as_str())
                .set("book", row.book.as_str())
                .set("usdc_mint", row.usdc_mint.as_str())
                .set("vault", row.vault.as_str())
                .set("market_id_hex", row.market_id_hex.as_str())
                .set("outcome_count", row.outcome_count.to_string());
        });
        tables
            .upsert_row("markets", row.market.as_str())
            .set("authority", row.authority.as_str())
            .set("book", row.book.as_str())
            .set("usdc_mint", row.usdc_mint.as_str())
            .set("vault", row.vault.as_str())
            .set("market_id_hex", row.market_id_hex.as_str())
            .set("outcome_count", row.outcome_count.to_string())
            .set("resolved", "false")
            .set("winner", "0")
            .max("last_slot", slot as i64);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.market_open_traders {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "market_open_traders", &row.signature, &ix, slot, |event| {
            event.set("owner", row.owner.as_str()).set("market", row.market.as_str()).set("trader", row.trader.as_str());
        });
        tables.upsert_row("market_cash", row.trader.as_str()).set("owner", row.owner.as_str()).set("market", row.market.as_str()).max("last_slot", slot as i64);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.market_deposits {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "market_deposits", &row.signature, &ix, slot, |event| {
            event.set("owner", row.owner.as_str()).set("market", row.market.as_str()).set("trader", row.trader.as_str()).set("amount", row.amount.as_str());
        });
        tables.upsert_row("market_cash", row.trader.as_str()).set("owner", row.owner.as_str()).set("market", row.market.as_str()).add("cash_micro", row.amount.as_str()).max("last_slot", slot as i64);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.market_withdraws {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "market_withdraws", &row.signature, &ix, slot, |event| {
            event.set("owner", row.owner.as_str()).set("market", row.market.as_str()).set("trader", row.trader.as_str()).set("amount", row.amount.as_str());
        });
        tables.upsert_row("market_cash", row.trader.as_str()).set("owner", row.owner.as_str()).set("market", row.market.as_str()).sub("cash_micro", row.amount.as_str()).max("last_slot", slot as i64);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.market_place_orders {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "market_orders", &row.signature, &ix, slot, |event| {
            event
                .set("owner", row.owner.as_str())
                .set("market", row.market.as_str())
                .set("book", row.book.as_str())
                .set("trader", row.trader.as_str())
                .set("outcome_index", row.outcome_index.to_string())
                .set("side", row.side.to_string())
                .set("price_tenths", row.price_tenths.to_string())
                .set("qty", row.qty.as_str())
                .set("locked_cash", row.locked_cash.as_str())
                .set("status", "open");
        });
        if row.side == 0 && row.locked_cash != "0" {
            tables.upsert_row("market_cash", row.trader.as_str()).set("owner", row.owner.as_str()).set("market", row.market.as_str()).sub("cash_micro", row.locked_cash.as_str()).max("last_slot", slot as i64);
        }
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.market_matches {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "market_matches", &row.signature, &ix, slot, |event| {
            event.set("market", row.market.as_str()).set("book", row.book.as_str()).set("bid_trader", row.bid_trader.as_str()).set("ask_trader", row.ask_trader.as_str());
        });
        bump_stats(&mut tables, &row.bid_trader, "0", "0", "0", slot);
        bump_stats(&mut tables, &row.ask_trader, "0", "0", "0", slot);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.market_mint_sets {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "market_mint_sets", &row.signature, &ix, slot, |event| {
            event.set("owner", row.owner.as_str()).set("market", row.market.as_str()).set("trader", row.trader.as_str()).set("qty", row.qty.as_str());
        });
        tables.upsert_row("market_cash", row.trader.as_str()).set("owner", row.owner.as_str()).set("market", row.market.as_str()).sub("cash_micro", row.qty.as_str()).max("last_slot", slot as i64);
        bump_stats(&mut tables, &row.owner, &row.qty, "0", "0", slot);
        add_platform(&mut tables, &slot_s, "0", &row.qty);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.market_resolves {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "market_resolves", &row.signature, &ix, slot, |event| {
            event.set("authority", row.authority.as_str()).set("market", row.market.as_str()).set("winner", row.winner.to_string());
        });
        tables.upsert_row("markets", row.market.as_str()).set("resolved", "true").set("winner", row.winner.to_string()).max("last_slot", slot as i64);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.market_redeems {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "market_redeems", &row.signature, &ix, slot, |event| {
            event.set("owner", row.owner.as_str()).set("market", row.market.as_str()).set("trader", row.trader.as_str());
        });
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.combo_open_vaults {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "combo_open_vaults", &row.signature, &ix, slot, |event| {
            event.set("owner", row.owner.as_str()).set("vault", row.vault.as_str()).set("cash_account", row.cash_account.as_str());
        });
        tables.upsert_row("combo_cash", row.cash_account.as_str()).set("owner", row.owner.as_str()).max("last_slot", slot as i64);
        tables.upsert_row("combo_vaults", row.vault.as_str()).set("owner", row.owner.as_str()).max("last_slot", slot as i64);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.combo_funds {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "combo_funds", &row.signature, &ix, slot, |event| {
            event.set("owner", row.owner.as_str()).set("cash_account", row.cash_account.as_str()).set("vault", row.vault.as_str()).set("amount", row.amount.as_str());
        });
        tables.upsert_row("combo_cash", row.cash_account.as_str()).set("owner", row.owner.as_str()).sub("cash_micro", row.amount.as_str()).max("last_slot", slot as i64);
        tables.upsert_row("combo_vaults", row.vault.as_str()).set("owner", row.owner.as_str()).add("cash_micro", row.amount.as_str()).max("last_slot", slot as i64);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.combo_opens {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "combo_opens", &row.signature, &ix, slot, |event| {
            event
                .set("taker", row.taker.as_str())
                .set("taker_cash", row.taker_cash.as_str())
                .set("maker_owner", row.maker_owner.as_str())
                .set("maker_vault", row.maker_vault.as_str())
                .set("combo", row.combo.as_str())
                .set("nonce", row.nonce.to_string())
                .set("stake", row.stake.as_str())
                .set("payout", row.payout.as_str())
                .set("leg_count", row.leg_count.to_string())
                .set("status", "open");
        });
        let kept = row.leg_count as usize;
        for (leg_index, leg) in row.legs.iter().take(kept).enumerate() {
            let index = leg_index.to_string();
            tables
                .create_row("combo_legs", [("combo", row.combo.as_str()), ("leg_index", index.as_str())])
                .set("signature", row.signature.as_str())
                .set("market", leg.market.as_str())
                .set("outcome_index", leg.outcome_index.to_string())
                .set("slot", &slot_s);
        }
        tables.upsert_row("combo_cash", row.taker_cash.as_str()).set("owner", row.taker.as_str()).sub("cash_micro", row.stake.as_str()).max("last_slot", slot as i64);
        tables.upsert_row("combo_positions", row.combo.as_str()).set("taker", row.taker.as_str()).set("maker_owner", row.maker_owner.as_str()).set("maker_vault", row.maker_vault.as_str()).set("stake", row.stake.as_str()).set("payout", row.payout.as_str()).set("status", "open").set("leg_count", row.leg_count.to_string()).max("last_slot", slot as i64);
        bump_stats(&mut tables, &row.taker, &row.stake, "0", "0", slot);
        add_platform(&mut tables, &slot_s, "0", &row.stake);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.combo_settles {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "combo_settles", &row.signature, &ix, slot, |event| {
            event.set("combo", row.combo.as_str()).set("maker_vault", row.maker_vault.as_str()).set("taker_cash", row.taker_cash.as_str());
        });
        tables.upsert_row("combo_positions", row.combo.as_str()).set("status", "settled").max("last_slot", slot as i64);
        count_instruction(&mut tables, &slot_s, false);
    }
    for row in &events.failures {
        let ix = row.instruction_index.to_string();
        insert_event(&mut tables, "failed_instructions", &row.signature, &ix, slot, |event| {
            event.set("program", row.program.as_str()).set("instruction_name", row.instruction_name.as_str()).set("error_text", row.error_text.as_str());
        });
        count_instruction(&mut tables, &slot_s, true);
    }

    if !slot_s.is_empty() {
        tables.upsert_row("indexer_checkpoint", "bagwork-devnet").max("last_slot", slot as i64);
    }
    tables.to_database_changes()
}

fn insert_event(tables: &mut Tables, table: &str, signature: &str, ix: &str, slot: u64, fill: impl FnOnce(&mut substreams_database_change::tables::Row)) {
    let slot_s = slot.to_string();
    let row = tables.create_row(table, [("signature", signature), ("instruction_index", ix)]);
    row.set("slot", slot_s.as_str());
    fill(row);
}

fn touch_vault(tables: &mut Tables, vault: &str, owner: &str, token_account: &str, usdc_mint: &str, slot: u64) {
    tables
        .upsert_row("vault_balances", vault)
        .set("owner", owner)
        .set("token_account", token_account)
        .set("usdc_mint", usdc_mint)
        .max("last_slot", slot as i64);
}

fn bump_stats(tables: &mut Tables, wallet: &str, volume: &str, fees: &str, pnl: &str, slot: u64) {
    let mut row = tables.upsert_row("trader_stats", wallet);
    row.add("trade_count", "1").max("last_slot", slot as i64);
    if volume != "0" {
        row.add("volume_micro", volume);
    }
    if fees != "0" {
        row.add("fees_paid_micro", fees);
    }
    if pnl != "0" {
        if pnl.starts_with('-') {
            row.sub("realized_pnl_micro", pnl.trim_start_matches('-'));
        } else {
            row.add("realized_pnl_micro", pnl);
        }
    }
}

fn add_platform(tables: &mut Tables, slot: &str, fees: &str, volume: &str) {
    let mut row = tables.upsert_row("platform_stats", "bagwork-devnet");
    row.max("last_slot", slot.parse::<i64>().unwrap_or(0));
    if fees != "0" {
        row.add("fees_micro", fees);
    }
    if volume != "0" {
        row.add("volume_micro", volume);
    }
}

fn count_instruction(tables: &mut Tables, slot: &str, failed: bool) {
    let mut row = tables.upsert_row("platform_stats", "bagwork-devnet");
    row.add("instruction_count", "1").max("last_slot", slot.parse::<i64>().unwrap_or(0));
    if failed {
        row.add("failed_count", "1");
    }
}

fn apply_cash_out(tables: &mut Tables, taker_vault: &str, maker_vault: &str, fee_vault: &str, taker_owner: &str, stake: &str, payout: &str, bid: &str, slot: u64) {
    let collateral = saturating_sub(payout, stake);
    tables.upsert_row("vault_balances", taker_vault).sub("locked_micro", stake).max("last_slot", slot as i64);
    tables.upsert_row("vault_balances", maker_vault).sub("locked_micro", collateral.as_str()).max("last_slot", slot as i64);
    let bid_n = parse_u128(bid);
    let stake_n = parse_u128(stake);
    if bid_n > stake_n {
        let profit = bid_n - stake_n;
        let fee = profit * 100 / 10_000;
        let paid = profit - fee;
        let profit_s = profit.to_string();
        let fee_s = fee.to_string();
        let paid_s = paid.to_string();
        tables.upsert_row("vault_balances", maker_vault).sub("gross_micro", profit_s.as_str());
        tables.upsert_row("vault_balances", taker_vault).set("owner", taker_owner).add("gross_micro", paid_s.as_str());
        tables.upsert_row("vault_balances", fee_vault).add("gross_micro", fee_s.as_str());
        bump_stats(tables, taker_owner, "0", "0", &paid_s, slot);
        bump_stats(tables, maker_vault, "0", "0", &format!("-{profit_s}"), slot);
        add_platform(tables, &slot.to_string(), &fee_s, "0");
    } else if bid_n < stake_n {
        let loss = stake_n - bid_n;
        let fee = loss * 100 / 10_000;
        let paid = loss - fee;
        let loss_s = loss.to_string();
        let fee_s = fee.to_string();
        let paid_s = paid.to_string();
        tables.upsert_row("vault_balances", taker_vault).set("owner", taker_owner).sub("gross_micro", loss_s.as_str());
        tables.upsert_row("vault_balances", maker_vault).add("gross_micro", paid_s.as_str());
        tables.upsert_row("vault_balances", fee_vault).add("gross_micro", fee_s.as_str());
        bump_stats(tables, taker_owner, "0", &fee_s, &format!("-{loss_s}"), slot);
        bump_stats(tables, maker_vault, "0", "0", &paid_s, slot);
        add_platform(tables, &slot.to_string(), &fee_s, "0");
    }
}

fn apply_settle(tables: &mut Tables, taker_vault: &str, maker_vault: &str, fee_vault: &str, outcome: u32, stake: &str, payout: &str, slot: u64) {
    let collateral = saturating_sub(payout, stake);
    tables.upsert_row("vault_balances", taker_vault).sub("locked_micro", stake).max("last_slot", slot as i64);
    tables.upsert_row("vault_balances", maker_vault).sub("locked_micro", collateral.as_str()).max("last_slot", slot as i64);
    match outcome {
        0 => {
            let profit = parse_u128(payout).saturating_sub(parse_u128(stake));
            let fee = profit * 100 / 10_000;
            let paid = profit - fee;
            let profit_s = profit.to_string();
            let fee_s = fee.to_string();
            let paid_s = paid.to_string();
            tables.upsert_row("vault_balances", maker_vault).sub("gross_micro", profit_s.as_str());
            tables.upsert_row("vault_balances", taker_vault).add("gross_micro", paid_s.as_str());
            tables.upsert_row("vault_balances", fee_vault).add("gross_micro", fee_s.as_str());
            bump_stats(tables, taker_vault, "0", "0", &paid_s, slot);
            bump_stats(tables, maker_vault, "0", "0", &format!("-{profit_s}"), slot);
            add_platform(tables, &slot.to_string(), &fee_s, "0");
        }
        1 => {
            let stake_n = parse_u128(stake);
            let fee = stake_n * 100 / 10_000;
            let paid = stake_n - fee;
            let fee_s = fee.to_string();
            let paid_s = paid.to_string();
            tables.upsert_row("vault_balances", taker_vault).sub("gross_micro", stake);
            tables.upsert_row("vault_balances", maker_vault).add("gross_micro", paid_s.as_str());
            tables.upsert_row("vault_balances", fee_vault).add("gross_micro", fee_s.as_str());
            bump_stats(tables, taker_vault, "0", &fee_s, &format!("-{stake}"), slot);
            bump_stats(tables, maker_vault, "0", "0", &paid_s, slot);
            add_platform(tables, &slot.to_string(), &fee_s, "0");
        }
        _ => {}
    }
}

fn parse_u128(value: &str) -> u128 {
    value.parse().unwrap_or(0)
}

fn saturating_sub(left: &str, right: &str) -> String {
    parse_u128(left).saturating_sub(parse_u128(right)).to_string()
}
