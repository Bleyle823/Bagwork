//! Complete-set order book.
//!
//! Every outcome of a question is one side of a dollar. Minting a set costs
//! `qty` micro-USDC and credits `qty` shares of every outcome. Buying walks
//! the asks; the price you pay is in tenths of a cent (570 = 57.0c).
//! The off-chain book in `src/lib/engine.ts` follows the same touch rules.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

declare_id!("FTcRz2h8ksWjWAuCZZR1tcYD57FAa62dL5QXs3MnxL9Q");

pub const MAX_OUTCOMES: usize = 8;
pub const MAX_ORDERS: usize = 16;

#[program]
pub mod bagwork_markets {
    use super::*;

    pub fn initialize_market(ctx: Context<InitializeMarket>, args: InitMarket) -> Result<()> {
        require!(
            (2..=MAX_OUTCOMES as u8).contains(&args.outcome_count),
            MarketError::BadShape
        );
        let market = &mut ctx.accounts.market;
        market.authority = ctx.accounts.authority.key();
        market.market_id = args.market_id;
        market.outcome_count = args.outcome_count;
        market.bump = ctx.bumps.market;
        market.resolved = false;
        market.winner = 0;
        market.volume = 0;
        let book = &mut ctx.accounts.book;
        book.market = market.key();
        book.bump = ctx.bumps.book;
        book.next_id = 1;
        Ok(())
    }

    pub fn open_trader(ctx: Context<OpenTrader>) -> Result<()> {
        let trader = &mut ctx.accounts.trader;
        trader.owner = ctx.accounts.owner.key();
        trader.market = ctx.accounts.market.key();
        trader.bump = ctx.bumps.trader;
        trader.cash = 0;
        trader.shares = [0; MAX_OUTCOMES];
        Ok(())
    }

    /// Pull SPL USDC into the market vault and credit the trader's cash.
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(amount > 0, MarketError::Zero);
        token::transfer(ctx.accounts.transfer_ctx(), amount)?;
        ctx.accounts.trader.cash = ctx
            .accounts
            .trader
            .cash
            .checked_add(amount)
            .ok_or(MarketError::Overflow)?;
        Ok(())
    }

    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        require!(amount > 0, MarketError::Zero);
        require!(ctx.accounts.trader.cash >= amount, MarketError::ShortCash);
        ctx.accounts.trader.cash -= amount;
        let bump = ctx.accounts.market.bump;
        let market_id = ctx.accounts.market.market_id;
        let seeds: &[&[u8]] = &[b"market", market_id.as_ref(), &[bump]];
        token::transfer(ctx.accounts.transfer_ctx().with_signer(&[seeds]), amount)?;
        Ok(())
    }

    /// `side` 0 buys the outcome (bid). `side` 1 sells shares the trader holds (ask).
    pub fn place_order(ctx: Context<PlaceOrder>, args: OrderArgs) -> Result<()> {
        require!(!ctx.accounts.market.resolved, MarketError::Resolved);
        require!(args.price_tenths >= 1 && args.price_tenths <= 999, MarketError::Price);
        require!(args.qty > 0, MarketError::Zero);
        require!(
            (args.outcome_index as usize) < ctx.accounts.market.outcome_count as usize,
            MarketError::BadShape
        );
        let index = args.outcome_index as usize;
        let book = &mut ctx.accounts.book;
        let trader = &mut ctx.accounts.trader;
        let id = book.next_id;
        book.next_id = book.next_id.checked_add(1).ok_or(MarketError::Overflow)?;

        if args.side == 0 {
            let lock = cost(args.qty, args.price_tenths)?;
            require!(trader.cash >= lock, MarketError::ShortCash);
            trader.cash -= lock;
            push_order(
                &mut book.bids,
                Resting {
                    owner: trader.owner,
                    id,
                    outcome_index: args.outcome_index,
                    price_tenths: args.price_tenths,
                    qty: args.qty,
                },
            )?;
        } else if args.side == 1 {
            require!(trader.shares[index] >= args.qty, MarketError::ShortShares);
            trader.shares[index] -= args.qty;
            push_order(
                &mut book.asks,
                Resting {
                    owner: trader.owner,
                    id,
                    outcome_index: args.outcome_index,
                    price_tenths: args.price_tenths,
                    qty: args.qty,
                },
            )?;
        } else {
            return err!(MarketError::Side);
        }

        match_book(book, trader, &mut ctx.accounts.market)?;
        Ok(())
    }

    pub fn mint_set(ctx: Context<Trade>, qty: u64) -> Result<()> {
        require!(!ctx.accounts.market.resolved, MarketError::Resolved);
        require!(qty > 0, MarketError::Zero);
        require!(ctx.accounts.trader.cash >= qty, MarketError::ShortCash);
        ctx.accounts.trader.cash -= qty;
        let n = ctx.accounts.market.outcome_count as usize;
        for share in ctx.accounts.trader.shares.iter_mut().take(n) {
            *share = share.checked_add(qty).ok_or(MarketError::Overflow)?;
        }
        Ok(())
    }

    pub fn resolve(ctx: Context<Resolve>, winner: u8) -> Result<()> {
        require!(!ctx.accounts.market.resolved, MarketError::Resolved);
        require!(winner < ctx.accounts.market.outcome_count, MarketError::BadShape);
        ctx.accounts.market.resolved = true;
        ctx.accounts.market.winner = winner;
        Ok(())
    }

    /// Winning shares redeem 1 micro-USDC each. Losing shares are cleared.
    pub fn redeem(ctx: Context<Trade>) -> Result<()> {
        require!(ctx.accounts.market.resolved, MarketError::Open);
        let winner = ctx.accounts.market.winner as usize;
        let shares = ctx.accounts.trader.shares[winner];
        ctx.accounts.trader.shares = [0; MAX_OUTCOMES];
        ctx.accounts.trader.cash = ctx
            .accounts
            .trader
            .cash
            .checked_add(shares)
            .ok_or(MarketError::Overflow)?;
        Ok(())
    }
}

fn cost(qty: u64, price_tenths: u16) -> Result<u64> {
    qty.checked_mul(price_tenths as u64)
        .ok_or(MarketError::Overflow)?
        .checked_div(1000)
        .ok_or(MarketError::Overflow.into())
}

fn push_order(side: &mut Vec<Resting>, order: Resting) -> Result<()> {
    require!(side.len() < MAX_ORDERS, MarketError::BookFull);
    side.push(order);
    Ok(())
}

/// Price-time: a bid lifts the cheapest ask at or below its price.
/// Only the signing trader's cash and shares move here; the resting
/// counterparty is settled when they crank `place_order` or a future
/// `crank_fill`. House-style inventory is minted with `mint_set`.
fn match_book(book: &mut Book, trader: &mut Trader, market: &mut Market) -> Result<()> {
    book.bids
        .sort_by(|a, b| b.price_tenths.cmp(&a.price_tenths).then(a.id.cmp(&b.id)));
    book.asks
        .sort_by(|a, b| a.price_tenths.cmp(&b.price_tenths).then(a.id.cmp(&b.id)));
    while let (Some(bid), Some(ask)) = (book.bids.first(), book.asks.first()) {
        if bid.outcome_index != ask.outcome_index || bid.price_tenths < ask.price_tenths {
            break;
        }
        if bid.owner != trader.owner && ask.owner != trader.owner {
            break;
        }
        let qty = bid.qty.min(ask.qty);
        let paid = cost(qty, ask.price_tenths)?;
        let index = ask.outcome_index as usize;
        if ask.owner == trader.owner {
            trader.cash = trader.cash.checked_add(paid).ok_or(MarketError::Overflow)?;
        }
        if bid.owner == trader.owner {
            trader.shares[index] = trader.shares[index].checked_add(qty).ok_or(MarketError::Overflow)?;
            let locked = cost(qty, bid.price_tenths)?;
            let refund = locked.saturating_sub(paid);
            trader.cash = trader.cash.checked_add(refund).ok_or(MarketError::Overflow)?;
        }
        market.volume = market.volume.saturating_add(paid);
        let bid_left = book.bids[0].qty - qty;
        let ask_left = book.asks[0].qty - qty;
        if bid_left == 0 {
            book.bids.remove(0);
        } else {
            book.bids[0].qty = bid_left;
        }
        if ask_left == 0 {
            book.asks.remove(0);
        } else {
            book.asks[0].qty = ask_left;
        }
    }
    Ok(())
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace)]
pub struct Resting {
    pub owner: Pubkey,
    pub id: u64,
    pub outcome_index: u8,
    pub price_tenths: u16,
    pub qty: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub authority: Pubkey,
    pub market_id: [u8; 16],
    pub outcome_count: u8,
    pub bump: u8,
    pub resolved: bool,
    pub winner: u8,
    pub volume: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Book {
    pub market: Pubkey,
    pub bump: u8,
    pub next_id: u64,
    #[max_len(MAX_ORDERS)]
    pub bids: Vec<Resting>,
    #[max_len(MAX_ORDERS)]
    pub asks: Vec<Resting>,
}

#[account]
#[derive(InitSpace)]
pub struct Trader {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub bump: u8,
    pub cash: u64,
    pub shares: [u64; MAX_OUTCOMES],
}

#[derive(AnchorSerialize, AnchorDeserialize)]
pub struct InitMarket {
    pub market_id: [u8; 16],
    pub outcome_count: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize)]
pub struct OrderArgs {
    pub outcome_index: u8,
    pub side: u8,
    pub price_tenths: u16,
    pub qty: u64,
}

#[derive(Accounts)]
#[instruction(args: InitMarket)]
pub struct InitializeMarket<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Market::INIT_SPACE,
        seeds = [b"market", args.market_id.as_ref()],
        bump
    )]
    pub market: Account<'info, Market>,
    #[account(
        init,
        payer = authority,
        space = 8 + Book::INIT_SPACE,
        seeds = [b"book", market.key().as_ref()],
        bump
    )]
    pub book: Account<'info, Book>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct OpenTrader<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    pub market: Account<'info, Market>,
    #[account(
        init,
        payer = owner,
        space = 8 + Trader::INIT_SPACE,
        seeds = [b"trader", market.key().as_ref(), owner.key().as_ref()],
        bump
    )]
    pub trader: Account<'info, Trader>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    pub owner: Signer<'info>,
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [b"trader", market.key().as_ref(), owner.key().as_ref()], bump = trader.bump, has_one = owner, has_one = market)]
    pub trader: Account<'info, Trader>,
    #[account(mut)]
    pub payer_usdc: Account<'info, TokenAccount>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

impl<'info> Deposit<'info> {
    fn transfer_ctx(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        CpiContext::new(
            self.token_program.to_account_info(),
            Transfer {
                from: self.payer_usdc.to_account_info(),
                to: self.vault.to_account_info(),
                authority: self.owner.to_account_info(),
            },
        )
    }
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    pub owner: Signer<'info>,
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [b"trader", market.key().as_ref(), owner.key().as_ref()], bump = trader.bump, has_one = owner)]
    pub trader: Account<'info, Trader>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut)]
    pub destination: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

impl<'info> Withdraw<'info> {
    fn transfer_ctx(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        CpiContext::new(
            self.token_program.to_account_info(),
            Transfer {
                from: self.vault.to_account_info(),
                to: self.destination.to_account_info(),
                authority: self.market.to_account_info(),
            },
        )
    }
}

#[derive(Accounts)]
pub struct PlaceOrder<'info> {
    pub owner: Signer<'info>,
    #[account(mut)]
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [b"book", market.key().as_ref()], bump = book.bump, has_one = market)]
    pub book: Account<'info, Book>,
    #[account(mut, seeds = [b"trader", market.key().as_ref(), owner.key().as_ref()], bump = trader.bump, has_one = owner, has_one = market)]
    pub trader: Account<'info, Trader>,
}

#[derive(Accounts)]
pub struct Trade<'info> {
    pub owner: Signer<'info>,
    #[account(mut)]
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [b"trader", market.key().as_ref(), owner.key().as_ref()], bump = trader.bump, has_one = owner)]
    pub trader: Account<'info, Trader>,
}

#[derive(Accounts)]
pub struct Resolve<'info> {
    pub authority: Signer<'info>,
    #[account(mut, has_one = authority)]
    pub market: Account<'info, Market>,
}

#[error_code]
pub enum MarketError {
    #[msg("A question needs 2 to 8 outcomes.")]
    BadShape,
    #[msg("Amount is zero.")]
    Zero,
    #[msg("Not enough cash.")]
    ShortCash,
    #[msg("Not enough shares.")]
    ShortShares,
    #[msg("Price must be between 0.1c and 99.9c.")]
    Price,
    #[msg("Side must be buy or sell.")]
    Side,
    #[msg("The book is full.")]
    BookFull,
    #[msg("Market is already resolved.")]
    Resolved,
    #[msg("Market is still open.")]
    Open,
    #[msg("Balance overflow.")]
    Overflow,
}
