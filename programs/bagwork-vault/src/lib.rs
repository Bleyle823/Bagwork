//! Trader vault for devnet test USDC.
//!
//! One vault per trader. Gross is the token balance credited to the trader.
//! Locked is collateral sitting on an open parlay. Free is gross minus locked.
//! A parlay locks the taker's stake and the maker's collateral in one instruction.
//! Settlement is one of three paths: every leg wins, any leg loses, or a void.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, MintTo, Token, TokenAccount, Transfer};

declare_id!("7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU");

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

    /// Lock taker stake and maker collateral together. Neither side can be half-funded.
    pub fn lock_parlay(ctx: Context<LockParlay>, stake: u64, collateral: u64) -> Result<()> {
        require!(stake > 0 && collateral > 0, VaultError::Amount);
        require!(ctx.accounts.taker.owner == ctx.accounts.taker_owner.key(), VaultError::Owner);
        require!(free(&ctx.accounts.taker) >= stake, VaultError::Locked);
        require!(free(&ctx.accounts.maker) >= collateral, VaultError::Locked);
        ctx.accounts.taker.locked = ctx.accounts.taker.locked.checked_add(stake).ok_or(VaultError::Overflow)?;
        ctx.accounts.maker.locked = ctx.accounts.maker.locked.checked_add(collateral).ok_or(VaultError::Overflow)?;
        Ok(())
    }

    /// `outcome` 0 the taker wins, 1 the taker loses, 2 the leg is void and both sides are released.
    pub fn settle(ctx: Context<Settle>, outcome: u8, stake: u64, payout: u64) -> Result<()> {
        require!(payout > stake, VaultError::Amount);
        let collateral = payout - stake;
        require!(ctx.accounts.taker.locked >= stake, VaultError::Locked);
        require!(ctx.accounts.maker.locked >= collateral, VaultError::Locked);
        ctx.accounts.taker.locked -= stake;
        ctx.accounts.maker.locked -= collateral;
        match outcome {
            0 => {
                let profit = payout - stake;
                let fee = profit * PROFIT_FEE_BPS / 10_000;
                // The taker already holds `stake`. The maker pays the profit, minus the fee frozen at open.
                move_gross(&mut ctx.accounts.maker, &mut ctx.accounts.taker, profit - fee)?;
                move_gross(&mut ctx.accounts.maker, &mut ctx.accounts.fee, fee)?;
            }
            1 => {
                let profit = stake;
                let fee = profit * PROFIT_FEE_BPS / 10_000;
                move_gross(&mut ctx.accounts.taker, &mut ctx.accounts.maker, stake - fee)?;
                move_gross(&mut ctx.accounts.taker, &mut ctx.accounts.fee, fee)?;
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
    #[account(mut)]
    pub maker: Account<'info, Vault>,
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
