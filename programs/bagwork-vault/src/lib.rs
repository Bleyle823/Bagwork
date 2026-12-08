//! Trader vault for devnet test USDC.
//!
//! One vault per trader. Gross is the token balance credited to the trader.
//! Locked is collateral sitting on an open parlay. Free is gross minus locked.
//! A parlay takes the taker fee in tokens, then locks stake and maker collateral.
//! Cash-out and settlement move the same amounts in gross and in the token accounts.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, MintTo, Token, TokenAccount, Transfer};

declare_id!("GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv");

pub const PROFIT_FEE_BPS: u64 = 100;
pub const FAUCET_CAP: u64 = 1_000_000_000;

#[program]
pub mod bagwork_vault {
    use super::*;

    pub fn open_vault(ctx: Context<OpenVault>) -> Result<()> {
        let vault = &mut ctx.accounts.vault;
        vault.owner = ctx.accounts.owner.key();
        vault.bump = ctx.bumps.vault;
        vault.gross = 0;
        vault.locked = 0;
        vault.usdc_mint = ctx.accounts.usdc_mint.key();
        vault.token_account = ctx.accounts.token_account.key();
        vault.faucet_taken = 0;
        Ok(())
    }

    /// Devnet only. Mints test USDC into the vault, capped per trader.
    pub fn faucet(ctx: Context<Faucet>, amount: u64) -> Result<()> {
        require!(amount > 0 && amount <= FAUCET_CAP, VaultError::Amount);
        let next = ctx
            .accounts
            .vault
            .faucet_taken
            .checked_add(amount)
            .ok_or(VaultError::Overflow)?;
        require!(next <= FAUCET_CAP * 10, VaultError::Amount);
        let bump = ctx.bumps.mint_authority;
        let seeds: &[&[u8]] = &[b"faucet", &[bump]];
        token::mint_to(ctx.accounts.mint_ctx().with_signer(&[seeds]), amount)?;
        ctx.accounts.vault.faucet_taken = next;
        ctx.accounts.vault.gross = ctx
            .accounts
            .vault
            .gross
            .checked_add(amount)
            .ok_or(VaultError::Overflow)?;
        Ok(())
    }

    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(amount > 0, VaultError::Amount);
        token::transfer(ctx.accounts.transfer_in(), amount)?;
        ctx.accounts.vault.gross = ctx
            .accounts
            .vault
            .gross
            .checked_add(amount)
            .ok_or(VaultError::Overflow)?;
        Ok(())
    }

    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        require!(amount > 0, VaultError::Amount);
        require!(free(&ctx.accounts.vault) >= amount, VaultError::Locked);
        ctx.accounts.vault.gross -= amount;
        let bump = ctx.accounts.vault.bump;
        let owner = ctx.accounts.vault.owner;
        let seeds: &[&[u8]] = &[b"vault", owner.as_ref(), &[bump]];
        token::transfer(ctx.accounts.transfer_out().with_signer(&[seeds]), amount)?;
        Ok(())
    }

    /// Take the taker fee, then lock stake and maker collateral together.
    pub fn lock_parlay(ctx: Context<LockParlay>, stake: u64, collateral: u64, fee: u64) -> Result<()> {
        require!(stake > 0 && collateral > 0, VaultError::Amount);
        require!(ctx.accounts.taker.owner == ctx.accounts.taker_owner.key(), VaultError::Owner);
        let needed = stake.checked_add(fee).ok_or(VaultError::Overflow)?;
        require!(free(&ctx.accounts.taker) >= needed, VaultError::Locked);
        require!(free(&ctx.accounts.maker) >= collateral, VaultError::Locked);
        let owner = ctx.accounts.taker.owner;
        let bump = ctx.accounts.taker.bump;
        let taker_info = ctx.accounts.taker.to_account_info();
        let taker_tokens = ctx.accounts.taker_tokens.to_account_info();
        let fee_tokens = ctx.accounts.fee_tokens.to_account_info();
        let token_program = ctx.accounts.token_program.to_account_info();
        move_gross(&mut ctx.accounts.taker, &mut ctx.accounts.fee, fee)?;
        pay_vault(owner, bump, taker_info, taker_tokens, fee_tokens, token_program, fee)?;
        ctx.accounts.taker.locked = ctx.accounts.taker.locked.checked_add(stake).ok_or(VaultError::Overflow)?;
        ctx.accounts.maker.locked = ctx.accounts.maker.locked.checked_add(collateral).ok_or(VaultError::Overflow)?;
        Ok(())
    }

    /// Taker sells the locked parlay back to the maker at `bid`.
    pub fn cash_out(ctx: Context<CashOut>, stake: u64, payout: u64, bid: u64) -> Result<()> {
        require!(stake > 0 && payout > stake, VaultError::Amount);
        require!(bid > 0 && bid <= payout, VaultError::Amount);
        require!(ctx.accounts.taker.owner == ctx.accounts.taker_owner.key(), VaultError::Owner);
        let collateral = payout.checked_sub(stake).ok_or(VaultError::Overflow)?;
        require!(ctx.accounts.taker.locked >= stake, VaultError::Locked);
        require!(ctx.accounts.maker.locked >= collateral, VaultError::Locked);
        ctx.accounts.taker.locked = ctx.accounts.taker.locked.checked_sub(stake).ok_or(VaultError::Locked)?;
        ctx.accounts.maker.locked = ctx.accounts.maker.locked.checked_sub(collateral).ok_or(VaultError::Locked)?;
        if bid > stake {
            let profit = bid.checked_sub(stake).ok_or(VaultError::Overflow)?;
            let maker_info = ctx.accounts.maker.to_account_info();
            let maker_tokens = ctx.accounts.maker_tokens.to_account_info();
            let taker_tokens = ctx.accounts.taker_tokens.to_account_info();
            let fee_tokens = ctx.accounts.fee_tokens.to_account_info();
            let token_program = ctx.accounts.token_program.to_account_info();
            pay_pair(
                &mut ctx.accounts.maker,
                &mut ctx.accounts.taker,
                &mut ctx.accounts.fee,
                maker_info,
                maker_tokens,
                taker_tokens,
                fee_tokens,
                token_program,
                profit,
            )?;
        } else if bid < stake {
            let loss = stake.checked_sub(bid).ok_or(VaultError::Overflow)?;
            let taker_info = ctx.accounts.taker.to_account_info();
            let taker_tokens = ctx.accounts.taker_tokens.to_account_info();
            let maker_tokens = ctx.accounts.maker_tokens.to_account_info();
            let fee_tokens = ctx.accounts.fee_tokens.to_account_info();
            let token_program = ctx.accounts.token_program.to_account_info();
            pay_pair(
                &mut ctx.accounts.taker,
                &mut ctx.accounts.maker,
                &mut ctx.accounts.fee,
                taker_info,
                taker_tokens,
                maker_tokens,
                fee_tokens,
                token_program,
                loss,
            )?;
        }
        Ok(())
    }

    /// `outcome` 0 the taker wins, 1 the taker loses, 2 the leg is void and both sides are released.
    pub fn settle(ctx: Context<Settle>, outcome: u8, stake: u64, payout: u64) -> Result<()> {
        require!(payout > stake, VaultError::Amount);
        let collateral = payout.checked_sub(stake).ok_or(VaultError::Overflow)?;
        require!(ctx.accounts.taker.locked >= stake, VaultError::Locked);
        require!(ctx.accounts.maker.locked >= collateral, VaultError::Locked);
        ctx.accounts.taker.locked = ctx.accounts.taker.locked.checked_sub(stake).ok_or(VaultError::Locked)?;
        ctx.accounts.maker.locked = ctx.accounts.maker.locked.checked_sub(collateral).ok_or(VaultError::Locked)?;
        match outcome {
            0 => {
                let profit = payout.checked_sub(stake).ok_or(VaultError::Overflow)?;
                let maker_info = ctx.accounts.maker.to_account_info();
                let maker_tokens = ctx.accounts.maker_tokens.to_account_info();
                let taker_tokens = ctx.accounts.taker_tokens.to_account_info();
                let fee_tokens = ctx.accounts.fee_tokens.to_account_info();
                let token_program = ctx.accounts.token_program.to_account_info();
                pay_pair(
                    &mut ctx.accounts.maker,
                    &mut ctx.accounts.taker,
                    &mut ctx.accounts.fee,
                    maker_info,
                    maker_tokens,
                    taker_tokens,
                    fee_tokens,
                    token_program,
                    profit,
                )?;
            }
            1 => {
                let taker_info = ctx.accounts.taker.to_account_info();
                let taker_tokens = ctx.accounts.taker_tokens.to_account_info();
                let maker_tokens = ctx.accounts.maker_tokens.to_account_info();
                let fee_tokens = ctx.accounts.fee_tokens.to_account_info();
                let token_program = ctx.accounts.token_program.to_account_info();
                pay_pair(
                    &mut ctx.accounts.taker,
                    &mut ctx.accounts.maker,
                    &mut ctx.accounts.fee,
                    taker_info,
                    taker_tokens,
                    maker_tokens,
                    fee_tokens,
                    token_program,
                    stake,
                )?;
            }
            2 => {}
            _ => return err!(VaultError::Outcome),
        }
        Ok(())
    }
}

fn free(vault: &Vault) -> u64 {
    vault.gross.saturating_sub(vault.locked)
}

fn move_gross(from: &mut Vault, to: &mut Vault, amount: u64) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    from.gross = from.gross.checked_sub(amount).ok_or(VaultError::Locked)?;
    to.gross = to.gross.checked_add(amount).ok_or(VaultError::Overflow)?;
    Ok(())
}

fn pay_vault<'info>(
    owner: Pubkey,
    bump: u8,
    vault: AccountInfo<'info>,
    from_tokens: AccountInfo<'info>,
    to_tokens: AccountInfo<'info>,
    token_program: AccountInfo<'info>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let bump_seed = [bump];
    let seeds: [&[u8]; 3] = [b"vault", owner.as_ref(), bump_seed.as_ref()];
    token::transfer(
        CpiContext::new(
            token_program,
            Transfer {
                from: from_tokens,
                to: to_tokens,
                authority: vault,
            },
        )
        .with_signer(&[&seeds]),
        amount,
    )
}

fn pay_pair<'info>(
    from: &mut Vault,
    to: &mut Vault,
    fee_vault: &mut Vault,
    from_account: AccountInfo<'info>,
    from_tokens: AccountInfo<'info>,
    to_tokens: AccountInfo<'info>,
    fee_tokens: AccountInfo<'info>,
    token_program: AccountInfo<'info>,
    profit: u64,
) -> Result<()> {
    let fee = profit
        .checked_mul(PROFIT_FEE_BPS)
        .ok_or(VaultError::Overflow)?
        / 10_000;
    let paid = profit.checked_sub(fee).ok_or(VaultError::Overflow)?;
    let owner = from.owner;
    let bump = from.bump;
    move_gross(from, to, paid)?;
    move_gross(from, fee_vault, fee)?;
    pay_vault(
        owner,
        bump,
        from_account.clone(),
        from_tokens.clone(),
        to_tokens,
        token_program.clone(),
        paid,
    )?;
    pay_vault(owner, bump, from_account, from_tokens, fee_tokens, token_program, fee)
}

#[account]
pub struct Vault {
    pub owner: Pubkey,
    pub bump: u8,
    pub gross: u64,
    pub locked: u64,
    pub usdc_mint: Pubkey,
    pub token_account: Pubkey,
    pub faucet_taken: u64,
}

#[derive(Accounts)]
pub struct OpenVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(
        init,
        payer = owner,
        space = 8 + 32 + 1 + 8 + 8 + 32 + 32 + 8,
        seeds = [b"vault", owner.key().as_ref()],
        bump
    )]
    pub vault: Account<'info, Vault>,
    #[account(
        init,
        payer = owner,
        token::mint = usdc_mint,
        token::authority = vault,
        seeds = [b"tokens", owner.key().as_ref()],
        bump
    )]
    pub token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Faucet<'info> {
    pub owner: Signer<'info>,
    /// CHECK: PDA signer for the devnet test mint. It holds no data.
    #[account(seeds = [b"faucet"], bump)]
    pub mint_authority: UncheckedAccount<'info>,
    #[account(mut)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, seeds = [b"vault", owner.key().as_ref()], bump = vault.bump, has_one = owner)]
    pub vault: Account<'info, Vault>,
    #[account(mut, address = vault.token_account)]
    pub token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

impl<'info> Faucet<'info> {
    fn mint_ctx(&self) -> CpiContext<'_, '_, '_, 'info, MintTo<'info>> {
        CpiContext::new(
            self.token_program.to_account_info(),
            MintTo {
                mint: self.usdc_mint.to_account_info(),
                to: self.token_account.to_account_info(),
                authority: self.mint_authority.to_account_info(),
            },
        )
    }
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"vault", owner.key().as_ref()], bump = vault.bump, has_one = owner)]
    pub vault: Account<'info, Vault>,
    #[account(mut, address = vault.token_account)]
    pub token_account: Account<'info, TokenAccount>,
    #[account(mut)]
    pub source: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

impl<'info> Deposit<'info> {
    fn transfer_in(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        CpiContext::new(
            self.token_program.to_account_info(),
            Transfer {
                from: self.source.to_account_info(),
                to: self.token_account.to_account_info(),
                authority: self.owner.to_account_info(),
            },
        )
    }
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"vault", owner.key().as_ref()], bump = vault.bump, has_one = owner)]
    pub vault: Account<'info, Vault>,
    #[account(mut, address = vault.token_account)]
    pub token_account: Account<'info, TokenAccount>,
    #[account(mut)]
    pub destination: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

impl<'info> Withdraw<'info> {
    fn transfer_out(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        CpiContext::new(
            self.token_program.to_account_info(),
            Transfer {
                from: self.token_account.to_account_info(),
                to: self.destination.to_account_info(),
                authority: self.vault.to_account_info(),
            },
        )
    }
}

#[derive(Accounts)]
pub struct LockParlay<'info> {
    pub taker_owner: Signer<'info>,
    #[account(mut, seeds = [b"vault", taker_owner.key().as_ref()], bump = taker.bump)]
    pub taker: Account<'info, Vault>,
    #[account(mut, constraint = maker.usdc_mint == taker.usdc_mint)]
    pub maker: Account<'info, Vault>,
    #[account(mut, constraint = fee.usdc_mint == taker.usdc_mint)]
    pub fee: Account<'info, Vault>,
    #[account(mut, address = taker.token_account)]
    pub taker_tokens: Account<'info, TokenAccount>,
    #[account(mut, address = fee.token_account)]
    pub fee_tokens: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct CashOut<'info> {
    pub taker_owner: Signer<'info>,
    #[account(mut, seeds = [b"vault", taker_owner.key().as_ref()], bump = taker.bump)]
    pub taker: Account<'info, Vault>,
    #[account(mut, constraint = maker.usdc_mint == taker.usdc_mint)]
    pub maker: Account<'info, Vault>,
    #[account(mut, constraint = fee.usdc_mint == taker.usdc_mint)]
    pub fee: Account<'info, Vault>,
    #[account(mut, address = taker.token_account)]
    pub taker_tokens: Account<'info, TokenAccount>,
    #[account(mut, address = maker.token_account)]
    pub maker_tokens: Account<'info, TokenAccount>,
    #[account(mut, address = fee.token_account)]
    pub fee_tokens: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Settle<'info> {
    pub authority: Signer<'info>,
    #[account(mut)]
    pub taker: Account<'info, Vault>,
    #[account(mut)]
    pub maker: Account<'info, Vault>,
    #[account(mut)]
    pub fee: Account<'info, Vault>,
    #[account(mut, address = taker.token_account)]
    pub taker_tokens: Account<'info, TokenAccount>,
    #[account(mut, address = maker.token_account)]
    pub maker_tokens: Account<'info, TokenAccount>,
    #[account(mut, address = fee.token_account)]
    pub fee_tokens: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[error_code]
pub enum VaultError {
    #[msg("Amount is outside the faucet cap.")]
    Amount,
    #[msg("That balance is locked on an open parlay.")]
    Locked,
    #[msg("Overflow.")]
    Overflow,
    #[msg("Unknown settlement outcome.")]
    Outcome,
    #[msg("Vault owner mismatch.")]
    Owner,
}
