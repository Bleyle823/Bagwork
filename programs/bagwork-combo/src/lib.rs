//! Combo vault.
//!
//! A combo is 2 to 5 legs from different markets. It pays the taker only if
//! every leg wins. The maker locks the worst case the whole book can lose
//! at once, not the sum of the payouts. Two legs that pick different
//! outcomes of one question cannot both win, so they share one lock.
//! `worst_case` is the same function the app uses in `src/lib/collateral.ts`.

use anchor_lang::prelude::*;

declare_id!("2rMfsDQZWvqBM3vM1kyFN2DvKNhkQbcd5xH6BPUw1hoN");

pub const MARKETS_PROGRAM: Pubkey = pubkey!("FTcRz2h8ksWjWAuCZZR1tcYD57FAa62dL5QXs3MnxL9Q");
pub const MAX_LEGS: usize = 5;

#[program]
pub mod bagwork_combo {
    use super::*;

    pub fn open_vault(ctx: Context<OpenVault>) -> Result<()> {
        let vault = &mut ctx.accounts.vault;
        vault.owner = ctx.accounts.owner.key();
        vault.bump = ctx.bumps.vault;
        vault.cash = 0;
        vault.reserved = 0;
        let cash = &mut ctx.accounts.cash;
        cash.owner = ctx.accounts.owner.key();
        cash.bump = ctx.bumps.cash;
        cash.cash = 0;
        Ok(())
    }

    pub fn fund(ctx: Context<Fund>, amount: u64) -> Result<()> {
        require!(amount > 0, ComboError::Zero);
        ctx.accounts.payer.cash = ctx
            .accounts
            .payer
            .cash
            .checked_sub(amount)
            .ok_or(ComboError::Short)?;
        ctx.accounts.vault.cash = ctx
            .accounts
            .vault
            .cash
            .checked_add(amount)
            .ok_or(ComboError::Overflow)?;
        Ok(())
    }

    pub fn open_combo(ctx: Context<OpenCombo>, args: OpenComboArgs) -> Result<()> {
        require!(
            (2..=MAX_LEGS as u8).contains(&args.leg_count),
            ComboError::Legs
        );
        require!(args.payout > args.stake && args.stake > 0, ComboError::Price);
        let n = args.leg_count as usize;
        let mut seen = [Pubkey::default(); MAX_LEGS];
        for i in 0..n {
            require!(args.legs[i].market != Pubkey::default(), ComboError::Legs);
            require!(!seen[..i].contains(&args.legs[i].market), ComboError::SameQuestion);
            seen[i] = args.legs[i].market;
        }

        let loss = args.payout - args.stake;
        let mut losses = vec![loss];
        let mut leg_sets: Vec<Vec<Leg>> = vec![args.legs[..n].to_vec()];
        for info in ctx.remaining_accounts {
            let existing = Account::<ComboPosition>::try_from(info)?;
            require!(existing.maker == ctx.accounts.vault.key(), ComboError::Book);
            require!(existing.status == 0, ComboError::Book);
            losses.push(existing.payout.saturating_sub(existing.stake));
            leg_sets.push(existing.legs[..existing.leg_count as usize].to_vec());
        }
        require!(losses.len() <= 12, ComboError::Book);
        let requirement = worst_case(&losses, &leg_sets);
        require!(ctx.accounts.vault.cash >= requirement, ComboError::Short);
        require!(ctx.accounts.taker_cash.cash >= args.stake, ComboError::Short);

        ctx.accounts.taker_cash.cash -= args.stake;
        ctx.accounts.vault.reserved = requirement;

        let combo = &mut ctx.accounts.combo;
        combo.taker = ctx.accounts.taker.key();
        combo.maker = ctx.accounts.vault.key();
        combo.stake = args.stake;
        combo.payout = args.payout;
        combo.leg_count = args.leg_count;
        combo.legs = args.legs;
        combo.status = 0;
        combo.bump = ctx.bumps.combo;
        Ok(())
    }

    /// `markets` in remaining accounts follow leg order and are owned by bagwork_markets.
    /// Status 1 pays the taker. Status 2 returns the pot to the maker's free cash.
    pub fn settle(ctx: Context<Settle>) -> Result<()> {
        let combo = &mut ctx.accounts.combo;
        require!(combo.status == 0, ComboError::Settled);
        require!(
            ctx.remaining_accounts.len() == combo.leg_count as usize,
            ComboError::Legs
        );
        let mut won = true;
        for (index, info) in ctx.remaining_accounts.iter().enumerate() {
            require!(info.owner == &MARKETS_PROGRAM, ComboError::BadMarket);
            let (resolved, winner) = read_resolution(info)?;
            require!(resolved, ComboError::Open);
            if winner != combo.legs[index].outcome_index {
                won = false;
            }
        }
        if won {
            let pot = combo.payout;
            ctx.accounts.taker_cash.cash = ctx
                .accounts
                .taker_cash
                .cash
                .checked_add(pot)
                .ok_or(ComboError::Overflow)?;
            ctx.accounts.vault.cash = ctx.accounts.vault.cash.saturating_sub(combo.payout - combo.stake);
            combo.status = 1;
        } else {
            ctx.accounts.vault.cash = ctx.accounts.vault.cash.saturating_add(combo.stake);
            combo.status = 2;
        }
        ctx.accounts.vault.reserved = ctx.accounts.vault.reserved.saturating_sub(combo.payout - combo.stake);
        Ok(())
    }
}

/// Market account header written by bagwork_markets, after the 8-byte discriminator:
/// authority 32, market_id 16, outcome_count 1, bump 1, resolved 1, winner 1.
pub fn read_resolution(info: &AccountInfo) -> Result<(bool, u8)> {
    let data = info.try_borrow_data()?;
    let base = 8 + 32 + 16 + 1 + 1;
    require!(data.len() > base + 1, ComboError::BadMarket);
    Ok((data[base] == 1, data[base + 1]))
}

pub fn legs_conflict(a: &[Leg], b: &[Leg]) -> bool {
    for left in a {
        for right in b {
            if left.market == right.market && left.outcome_index != right.outcome_index {
                return true;
            }
        }
    }
    false
}

pub fn worst_case(losses: &[u64], legs: &[Vec<Leg>]) -> u64 {
    let n = losses.len();
    if n == 0 {
        return 0;
    }
    if n > 12 {
        return losses.iter().fold(0, |sum, loss| sum.saturating_add(*loss));
    }
    let mut best = 0u64;
    let total = 1u32 << n;
    for mask in 0..total {
        let mut ok = true;
        let mut loss = 0u64;
        for i in 0..n {
            if mask & (1 << i) == 0 {
                continue;
            }
            loss = loss.saturating_add(losses[i]);
            for j in (i + 1)..n {
                if mask & (1 << j) != 0 && legs_conflict(&legs[i], &legs[j]) {
                    ok = false;
                    break;
                }
            }
            if !ok {
                break;
            }
        }
        if ok && loss > best {
            best = loss;
        }
    }
    best
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace, PartialEq, Eq)]
pub struct Leg {
    pub market: Pubkey,
    pub outcome_index: u8,
}

#[account]
#[derive(InitSpace)]
pub struct MakerVault {
    pub owner: Pubkey,
    pub bump: u8,
    pub cash: u64,
    pub reserved: u64,
}

#[account]
#[derive(InitSpace)]
pub struct CashAccount {
    pub owner: Pubkey,
    pub bump: u8,
    pub cash: u64,
}

#[account]
#[derive(InitSpace)]
pub struct ComboPosition {
    pub taker: Pubkey,
    pub maker: Pubkey,
    pub stake: u64,
    pub payout: u64,
    pub leg_count: u8,
    pub legs: [Leg; MAX_LEGS],
    pub status: u8,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize)]
pub struct OpenComboArgs {
    pub nonce: u64,
    pub stake: u64,
    pub payout: u64,
    pub leg_count: u8,
    pub legs: [Leg; MAX_LEGS],
}

#[derive(Accounts)]
pub struct OpenVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(init, payer = owner, space = 8 + MakerVault::INIT_SPACE, seeds = [b"maker", owner.key().as_ref()], bump)]
    pub vault: Account<'info, MakerVault>,
    #[account(init, payer = owner, space = 8 + CashAccount::INIT_SPACE, seeds = [b"cash", owner.key().as_ref()], bump)]
    pub cash: Account<'info, CashAccount>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Fund<'info> {
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"cash", owner.key().as_ref()], bump = payer.bump, has_one = owner)]
    pub payer: Account<'info, CashAccount>,
    #[account(mut, seeds = [b"maker", owner.key().as_ref()], bump = vault.bump, has_one = owner)]
    pub vault: Account<'info, MakerVault>,
}

#[derive(Accounts)]
#[instruction(args: OpenComboArgs)]
pub struct OpenCombo<'info> {
    #[account(mut)]
    pub taker: Signer<'info>,
    #[account(mut, seeds = [b"cash", taker.key().as_ref()], bump = taker_cash.bump, constraint = taker_cash.owner == taker.key())]
    pub taker_cash: Account<'info, CashAccount>,
    /// CHECK: maker vault PDA authority. The taker cannot sign as the maker.
    pub maker_owner: UncheckedAccount<'info>,
    #[account(mut, seeds = [b"maker", maker_owner.key().as_ref()], bump = vault.bump)]
    pub vault: Account<'info, MakerVault>,
    #[account(
        init,
        payer = taker,
        space = 8 + ComboPosition::INIT_SPACE,
        seeds = [b"combo", taker.key().as_ref(), &args.nonce.to_le_bytes()],
        bump
    )]
    pub combo: Account<'info, ComboPosition>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(mut, constraint = combo.maker == vault.key())]
    pub combo: Account<'info, ComboPosition>,
    #[account(mut)]
    pub vault: Account<'info, MakerVault>,
    #[account(mut, seeds = [b"cash", combo.taker.as_ref()], bump = taker_cash.bump)]
    pub taker_cash: Account<'info, CashAccount>,
}

#[error_code]
pub enum ComboError {
    #[msg("A combo is 2 to 5 legs.")]
    Legs,
    #[msg("One outcome per question.")]
    SameQuestion,
    #[msg("Payout must be above the stake.")]
    Price,
    #[msg("Not enough cash for the worst case.")]
    Short,
    #[msg("Amount is zero.")]
    Zero,
    #[msg("That position is not in this maker book.")]
    Book,
    #[msg("Already settled.")]
    Settled,
    #[msg("A leg has not resolved.")]
    Open,
    #[msg("Leg account is not a Bagwork market.")]
    BadMarket,
    #[msg("Balance overflow.")]
    Overflow,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn leg(byte: u8, outcome: u8) -> Leg {
        let mut bytes = [0u8; 32];
        bytes[0] = byte;
        Leg {
            market: Pubkey::new_from_array(bytes),
            outcome_index: outcome,
        }
    }

    #[test]
    fn opposite_outcomes_share_one_lock() {
        let legs = vec![vec![leg(1, 0)], vec![leg(1, 1)]];
        assert_eq!(worst_case(&[180, 180], &legs), 180);
    }

    #[test]
    fn independent_combos_add() {
        let legs = vec![vec![leg(1, 0)], vec![leg(2, 0)]];
        assert_eq!(worst_case(&[180, 180], &legs), 360);
    }
}
