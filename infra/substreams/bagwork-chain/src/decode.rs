use crate::pb::bagwork::chain::v1::*;

const VAULT_OPEN: [u8; 8] = [181, 248, 228, 67, 6, 175, 37, 167];
const FAUCET: [u8; 8] = [0, 98, 59, 30, 144, 142, 113, 12];
const DEPOSIT: [u8; 8] = [242, 35, 198, 137, 82, 225, 242, 182];
const WITHDRAW: [u8; 8] = [183, 18, 70, 156, 148, 109, 161, 34];
const LOCK_PARLAY: [u8; 8] = [184, 54, 46, 188, 88, 226, 32, 133];
const CASH_OUT: [u8; 8] = [1, 110, 57, 58, 159, 157, 243, 192];
const SETTLE: [u8; 8] = [175, 42, 185, 87, 144, 131, 102, 212];
const INITIALIZE_MARKET: [u8; 8] = [35, 35, 189, 193, 155, 48, 170, 203];
const OPEN_TRADER: [u8; 8] = [223, 155, 155, 23, 151, 167, 170, 229];
const PLACE_ORDER: [u8; 8] = [51, 194, 155, 175, 109, 130, 96, 106];
const MATCH_ORDERS: [u8; 8] = [17, 1, 201, 93, 7, 51, 251, 134];
const MINT_SET: [u8; 8] = [91, 117, 1, 75, 201, 110, 110, 189];
const RESOLVE: [u8; 8] = [246, 150, 236, 206, 108, 63, 58, 10];
const REDEEM: [u8; 8] = [184, 12, 86, 149, 70, 196, 97, 225];
const FUND: [u8; 8] = [218, 188, 111, 221, 152, 113, 174, 7];
const OPEN_COMBO: [u8; 8] = [70, 40, 77, 10, 157, 2, 16, 99];

pub const PROGRAM_VAULT: &str = "vault";
pub const PROGRAM_MARKETS: &str = "markets";
pub const PROGRAM_COMBO: &str = "combo";

pub fn instruction_name(program: &str, disc: &[u8]) -> Option<&'static str> {
    let name = match program {
        PROGRAM_VAULT => match_disc(
            disc,
            &[
                (VAULT_OPEN, "open_vault"),
                (FAUCET, "faucet"),
                (DEPOSIT, "deposit"),
                (WITHDRAW, "withdraw"),
                (LOCK_PARLAY, "lock_parlay"),
                (CASH_OUT, "cash_out"),
                (SETTLE, "settle"),
            ],
        ),
        PROGRAM_MARKETS => match_disc(
            disc,
            &[
                (INITIALIZE_MARKET, "initialize_market"),
                (OPEN_TRADER, "open_trader"),
                (DEPOSIT, "deposit"),
                (WITHDRAW, "withdraw"),
                (PLACE_ORDER, "place_order"),
                (MATCH_ORDERS, "match_orders"),
                (MINT_SET, "mint_set"),
                (RESOLVE, "resolve"),
                (REDEEM, "redeem"),
            ],
        ),
        PROGRAM_COMBO => match_disc(
            disc,
            &[
                (VAULT_OPEN, "open_vault"),
                (FUND, "fund"),
                (OPEN_COMBO, "open_combo"),
                (SETTLE, "settle"),
            ],
        ),
        _ => None,
    };
    name
}

fn match_disc(disc: &[u8], pairs: &[([u8; 8], &'static str)]) -> Option<&'static str> {
    if disc.len() < 8 {
        return None;
    }
    let head: [u8; 8] = disc[..8].try_into().ok()?;
    pairs.iter().find(|(want, _)| *want == head).map(|(_, name)| *name)
}

fn u64_at(data: &[u8], offset: usize) -> Option<u64> {
    Some(u64::from_le_bytes(data.get(offset..offset + 8)?.try_into().ok()?))
}

fn u16_at(data: &[u8], offset: usize) -> Option<u16> {
    Some(u16::from_le_bytes(data.get(offset..offset + 2)?.try_into().ok()?))
}

fn u8_at(data: &[u8], offset: usize) -> Option<u8> {
    data.get(offset).copied()
}

fn acct<'a>(accounts: &'a [String], index: usize) -> Option<&'a str> {
    accounts.get(index).map(String::as_str)
}

fn need(accounts: &[String], len: usize) -> Option<()> {
    if accounts.len() >= len { Some(()) } else { None }
}

pub struct Ix<'a> {
    pub slot: u64,
    pub signature: &'a str,
    pub index: u32,
    pub data: &'a [u8],
    pub accounts: &'a [String],
}

pub fn decode_success(events: &mut Events, program: &str, ix: &Ix) -> bool {
    let Some(name) = instruction_name(program, ix.data) else {
        return false;
    };
    match (program, name) {
        (PROGRAM_VAULT, "open_vault") => decode_vault_open(events, ix).is_some(),
        (PROGRAM_VAULT, "faucet") => decode_vault_faucet(events, ix).is_some(),
        (PROGRAM_VAULT, "deposit") => decode_vault_deposit(events, ix).is_some(),
        (PROGRAM_VAULT, "withdraw") => decode_vault_withdraw(events, ix).is_some(),
        (PROGRAM_VAULT, "lock_parlay") => decode_vault_lock(events, ix).is_some(),
        (PROGRAM_VAULT, "cash_out") => decode_vault_cash_out(events, ix).is_some(),
        (PROGRAM_VAULT, "settle") => decode_vault_settle(events, ix).is_some(),
        (PROGRAM_MARKETS, "initialize_market") => decode_market_init(events, ix).is_some(),
        (PROGRAM_MARKETS, "open_trader") => decode_market_open_trader(events, ix).is_some(),
        (PROGRAM_MARKETS, "deposit") => decode_market_deposit(events, ix).is_some(),
        (PROGRAM_MARKETS, "withdraw") => decode_market_withdraw(events, ix).is_some(),
        (PROGRAM_MARKETS, "place_order") => decode_place_order(events, ix).is_some(),
        (PROGRAM_MARKETS, "match_orders") => decode_match(events, ix).is_some(),
        (PROGRAM_MARKETS, "mint_set") => decode_mint(events, ix).is_some(),
        (PROGRAM_MARKETS, "resolve") => decode_resolve(events, ix).is_some(),
        (PROGRAM_MARKETS, "redeem") => decode_redeem(events, ix).is_some(),
        (PROGRAM_COMBO, "open_vault") => decode_combo_open_vault(events, ix).is_some(),
        (PROGRAM_COMBO, "fund") => decode_combo_fund(events, ix).is_some(),
        (PROGRAM_COMBO, "open_combo") => decode_combo_open(events, ix).is_some(),
        (PROGRAM_COMBO, "settle") => decode_combo_settle(events, ix).is_some(),
        _ => false,
    }
}

fn decode_vault_open(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 4)?;
    events.vault_opens.push(VaultOpen {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        owner: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        usdc_mint: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        vault: acct(ix.accounts, 2).unwrap_or_default().to_string(),
        token_account: acct(ix.accounts, 3).unwrap_or_default().to_string(),
    });
    Some(())
}

fn decode_vault_faucet(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 5)?;
    let amount = u64_at(ix.data, 8)?;
    events.vault_faucets.push(VaultFaucet {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        owner: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        vault: acct(ix.accounts, 3).unwrap_or_default().to_string(),
        token_account: acct(ix.accounts, 4).unwrap_or_default().to_string(),
        amount: amount.to_string(),
    });
    Some(())
}

fn decode_vault_deposit(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 4)?;
    let amount = u64_at(ix.data, 8)?;
    events.vault_deposits.push(VaultDeposit {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        owner: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        vault: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        token_account: acct(ix.accounts, 2).unwrap_or_default().to_string(),
        source: acct(ix.accounts, 3).unwrap_or_default().to_string(),
        amount: amount.to_string(),
    });
    Some(())
}

fn decode_vault_withdraw(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 4)?;
    let amount = u64_at(ix.data, 8)?;
    events.vault_withdraws.push(VaultWithdraw {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        owner: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        vault: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        token_account: acct(ix.accounts, 2).unwrap_or_default().to_string(),
        destination: acct(ix.accounts, 3).unwrap_or_default().to_string(),
        amount: amount.to_string(),
    });
    Some(())
}

fn decode_vault_lock(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 4)?;
    let stake = u64_at(ix.data, 8)?;
    let collateral = u64_at(ix.data, 16)?;
    let fee = u64_at(ix.data, 24)?;
    events.vault_locks.push(VaultLockParlay {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        taker_owner: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        taker_vault: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        maker_vault: acct(ix.accounts, 2).unwrap_or_default().to_string(),
        fee_vault: acct(ix.accounts, 3).unwrap_or_default().to_string(),
        stake: stake.to_string(),
        collateral: collateral.to_string(),
        fee: fee.to_string(),
    });
    Some(())
}

fn decode_vault_cash_out(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 4)?;
    let stake = u64_at(ix.data, 8)?;
    let payout = u64_at(ix.data, 16)?;
    let bid = u64_at(ix.data, 24)?;
    events.vault_cash_outs.push(VaultCashOut {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        taker_owner: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        taker_vault: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        maker_vault: acct(ix.accounts, 2).unwrap_or_default().to_string(),
        fee_vault: acct(ix.accounts, 3).unwrap_or_default().to_string(),
        stake: stake.to_string(),
        payout: payout.to_string(),
        bid: bid.to_string(),
    });
    Some(())
}

fn decode_vault_settle(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 4)?;
    let outcome = u8_at(ix.data, 8)?;
    let stake = u64_at(ix.data, 9)?;
    let payout = u64_at(ix.data, 17)?;
    events.vault_settles.push(VaultSettle {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        authority: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        taker_vault: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        maker_vault: acct(ix.accounts, 2).unwrap_or_default().to_string(),
        fee_vault: acct(ix.accounts, 3).unwrap_or_default().to_string(),
        outcome: outcome as u32,
        stake: stake.to_string(),
        payout: payout.to_string(),
    });
    Some(())
}

fn decode_market_init(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 5)?;
    let id = ix.data.get(8..24)?;
    let outcome_count = u8_at(ix.data, 24)?;
    events.market_initializes.push(MarketInitialize {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        authority: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        market: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        book: acct(ix.accounts, 2).unwrap_or_default().to_string(),
        usdc_mint: acct(ix.accounts, 3).unwrap_or_default().to_string(),
        vault: acct(ix.accounts, 4).unwrap_or_default().to_string(),
        market_id_hex: hex_bytes(id),
        outcome_count: outcome_count as u32,
    });
    Some(())
}

fn decode_market_open_trader(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 3)?;
    events.market_open_traders.push(MarketOpenTrader {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        owner: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        market: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        trader: acct(ix.accounts, 2).unwrap_or_default().to_string(),
    });
    Some(())
}

fn decode_market_deposit(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 3)?;
    let amount = u64_at(ix.data, 8)?;
    events.market_deposits.push(MarketDeposit {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        owner: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        market: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        trader: acct(ix.accounts, 2).unwrap_or_default().to_string(),
        amount: amount.to_string(),
    });
    Some(())
}

fn decode_market_withdraw(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 3)?;
    let amount = u64_at(ix.data, 8)?;
    events.market_withdraws.push(MarketWithdraw {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        owner: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        market: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        trader: acct(ix.accounts, 2).unwrap_or_default().to_string(),
        amount: amount.to_string(),
    });
    Some(())
}

fn decode_place_order(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 4)?;
    let outcome_index = u8_at(ix.data, 8)?;
    let side = u8_at(ix.data, 9)?;
    let price_tenths = u16_at(ix.data, 10)?;
    let qty = u64_at(ix.data, 12)?;
    let locked = qty.saturating_mul(price_tenths as u64) / 1000;
    events.market_place_orders.push(MarketPlaceOrder {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        owner: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        market: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        book: acct(ix.accounts, 2).unwrap_or_default().to_string(),
        trader: acct(ix.accounts, 3).unwrap_or_default().to_string(),
        outcome_index: outcome_index as u32,
        side: side as u32,
        price_tenths: price_tenths as u32,
        qty: qty.to_string(),
        locked_cash: if side == 0 { locked.to_string() } else { "0".to_string() },
    });
    Some(())
}

fn decode_match(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 4)?;
    events.market_matches.push(MarketMatchOrders {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        market: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        book: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        bid_trader: acct(ix.accounts, 2).unwrap_or_default().to_string(),
        ask_trader: acct(ix.accounts, 3).unwrap_or_default().to_string(),
    });
    Some(())
}

fn decode_mint(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 3)?;
    let qty = u64_at(ix.data, 8)?;
    events.market_mint_sets.push(MarketMintSet {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        owner: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        market: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        trader: acct(ix.accounts, 2).unwrap_or_default().to_string(),
        qty: qty.to_string(),
    });
    Some(())
}

fn decode_resolve(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 2)?;
    let winner = u8_at(ix.data, 8)?;
    events.market_resolves.push(MarketResolve {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        authority: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        market: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        winner: winner as u32,
    });
    Some(())
}

fn decode_redeem(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 3)?;
    events.market_redeems.push(MarketRedeem {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        owner: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        market: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        trader: acct(ix.accounts, 2).unwrap_or_default().to_string(),
    });
    Some(())
}

fn decode_combo_open_vault(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 3)?;
    events.combo_open_vaults.push(ComboOpenVault {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        owner: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        vault: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        cash_account: acct(ix.accounts, 2).unwrap_or_default().to_string(),
    });
    Some(())
}

fn decode_combo_fund(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 3)?;
    let amount = u64_at(ix.data, 8)?;
    events.combo_funds.push(ComboFund {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        owner: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        cash_account: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        vault: acct(ix.accounts, 2).unwrap_or_default().to_string(),
        amount: amount.to_string(),
    });
    Some(())
}

fn decode_combo_open(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 5)?;
    let nonce = u64_at(ix.data, 8)?;
    let stake = u64_at(ix.data, 16)?;
    let payout = u64_at(ix.data, 24)?;
    let leg_count = u8_at(ix.data, 32)?;
    let mut legs = Vec::new();
    let mut offset = 33usize;
    for _ in 0..5 {
        let market_bytes = ix.data.get(offset..offset + 32)?;
        let outcome = u8_at(ix.data, offset + 32)?;
        legs.push(Leg {
            market: acct_string(market_bytes),
            outcome_index: outcome as u32,
        });
        offset += 33;
    }
    events.combo_opens.push(ComboOpen {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        taker: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        taker_cash: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        maker_owner: acct(ix.accounts, 2).unwrap_or_default().to_string(),
        maker_vault: acct(ix.accounts, 3).unwrap_or_default().to_string(),
        combo: acct(ix.accounts, 4).unwrap_or_default().to_string(),
        nonce,
        stake: stake.to_string(),
        payout: payout.to_string(),
        leg_count: leg_count as u32,
        legs,
    });
    Some(())
}

fn decode_combo_settle(events: &mut Events, ix: &Ix) -> Option<()> {
    need(ix.accounts, 3)?;
    events.combo_settles.push(ComboSettle {
        slot: ix.slot,
        signature: ix.signature.to_string(),
        instruction_index: ix.index,
        combo: acct(ix.accounts, 0).unwrap_or_default().to_string(),
        maker_vault: acct(ix.accounts, 1).unwrap_or_default().to_string(),
        taker_cash: acct(ix.accounts, 2).unwrap_or_default().to_string(),
    });
    Some(())
}

fn hex_bytes(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 0x0f) as usize] as char);
    }
    out
}

fn acct_string(bytes: &[u8]) -> String {
    bs58::encode(bytes).into_string()
}
