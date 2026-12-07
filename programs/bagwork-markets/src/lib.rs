//! Complete-set order book.
//!
//! Every outcome of a question is one side of a dollar. Minting a set costs
//! `qty` micro-USDC and credits `qty` shares of every outcome. Buying walks
//! the asks; the price you pay is in tenths of a cent (570 = 57.0c).
//! The off-chain book in `src/lib/engine.ts` follows the same touch rules.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("GHdTxQepFjVLxztDxJtaVAmaygtmafZ9KzrJ5RfDk6A7");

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
        market.usdc_mint = ctx.accounts.usdc_mint.key();
        market.vault = ctx.accounts.vault.key();
        market.vault_bump = ctx.bumps.vault;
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

        settle_self(book, trader, &mut ctx.accounts.market)?;
        Ok(())
    }

    /// Settle one crossing pair. The bid and ask accounts are the two resting
    /// traders, so the seller is paid and the buyer receives the shares.
    pub fn match_orders(ctx: Context<MatchOrders>) -> Result<()> {
        require!(!ctx.accounts.market.resolved, MarketError::Resolved);
        let market_key = ctx.accounts.market.key();
        require!(ctx.accounts.bid_trader.market == market_key, MarketError::Trader);
        require!(ctx.accounts.ask_trader.market == market_key, MarketError::Trader);
        let book = &mut ctx.accounts.book;
        sort_book(book);
        let (bid_index, ask_index) = first_cross(book, true, None).ok_or(MarketError::NoCross)?;
        let bid = book.bids[bid_index];
        let ask = book.asks[ask_index];
        require!(ctx.accounts.bid_trader.owner == bid.owner, MarketError::Trader);
        require!(ctx.accounts.ask_trader.owner == ask.owner, MarketError::Trader);
        let (qty, paid, refund, index) = fill_amounts(&bid, &ask)?;
        ctx.accounts.ask_trader.cash = ctx
            .accounts
            .ask_trader
            .cash
            .checked_add(paid)
            .ok_or(MarketError::Overflow)?;
        ctx.accounts.bid_trader.shares[index] = ctx.accounts.bid_trader.shares[index]
            .checked_add(qty)
            .ok_or(MarketError::Overflow)?;
        ctx.accounts.bid_trader.cash = ctx
            .accounts
            .bid_trader
            .cash
            .checked_add(refund)
            .ok_or(MarketError::Overflow)?;
        apply_qty(book, bid_index, ask_index, qty);
        ctx.accounts.market.volume = ctx.accounts.market.volume.saturating_add(paid);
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

fn sort_book(book: &mut Book) {
    book.bids
        .sort_by(|a, b| b.price_tenths.cmp(&a.price_tenths).then(a.id.cmp(&b.id)));
    book.asks
        .sort_by(|a, b| a.price_tenths.cmp(&b.price_tenths).then(a.id.cmp(&b.id)));
}

/// `distinct` keeps only crosses between two different traders.
/// `owner`, when set, keeps only that trader's own two-sided cross.
fn first_cross(book: &Book, distinct: bool, owner: Option<Pubkey>) -> Option<(usize, usize)> {
    for (bid_index, bid) in book.bids.iter().enumerate() {
        for (ask_index, ask) in book.asks.iter().enumerate() {
            if ask.outcome_index != bid.outcome_index || bid.price_tenths < ask.price_tenths {
                continue;
            }
            if let Some(owner) = owner {
                if bid.owner != owner || ask.owner != owner {
                    continue;
                }
            }
            let same = bid.owner == ask.owner;
            if distinct && same {
                continue;
            }
            if !distinct && !same {
                continue;
            }
            return Some((bid_index, ask_index));
        }
    }
    None
}

fn fill_amounts(bid: &Resting, ask: &Resting) -> Result<(u64, u64, u64, usize)> {
    let qty = bid.qty.min(ask.qty);
    let paid = cost(qty, ask.price_tenths)?;
    let locked = cost(qty, bid.price_tenths)?;
    let refund = locked.saturating_sub(paid);
    Ok((qty, paid, refund, ask.outcome_index as usize))
}

fn apply_qty(book: &mut Book, bid_index: usize, ask_index: usize, qty: u64) {
    if book.bids[bid_index].qty == qty {
        book.bids.remove(bid_index);
    } else {
        book.bids[bid_index].qty -= qty;
    }
    if book.asks[ask_index].qty == qty {
        book.asks.remove(ask_index);
    } else {
        book.asks[ask_index].qty -= qty;
    }
}

fn settle_self(book: &mut Book, trader: &mut Trader, market: &mut Market) -> Result<()> {
    loop {
        sort_book(book);
        let Some((bid_index, ask_index)) = first_cross(book, false, Some(trader.owner)) else {
            return Ok(());
        };
        let bid = book.bids[bid_index];
        let ask = book.asks[ask_index];
        let (qty, paid, refund, index) = fill_amounts(&bid, &ask)?;
        trader.cash = trader.cash.checked_add(paid).ok_or(MarketError::Overflow)?;
        trader.shares[index] = trader.shares[index].checked_add(qty).ok_or(MarketError::Overflow)?;
        trader.cash = trader.cash.checked_add(refund).ok_or(MarketError::Overflow)?;
        apply_qty(book, bid_index, ask_index, qty);
        market.volume = market.volume.saturating_add(paid);
    }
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
    pub usdc_mint: Pubkey,
    pub vault: Pubkey,
    pub vault_bump: u8,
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
    pub usdc_mint: Account<'info, Mint>,
    #[account(
        init,
        payer = authority,
        seeds = [b"vault", args.market_id.as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = market
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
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
    #[account(mut, constraint = payer_usdc.mint == market.usdc_mint, constraint = payer_usdc.owner == owner.key())]
    pub payer_usdc: Account<'info, TokenAccount>,
    #[account(mut, address = market.vault, constraint = vault.mint == market.usdc_mint, constraint = vault.owner == market.key())]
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
    #[account(mut, seeds = [b"trader", market.key().as_ref(), owner.key().as_ref()], bump = trader.bump, has_one = owner, has_one = market)]
    pub trader: Account<'info, Trader>,
    #[account(mut, address = market.vault, constraint = vault.mint == market.usdc_mint, constraint = vault.owner == market.key())]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, constraint = destination.mint == market.usdc_mint)]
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
pub struct MatchOrders<'info> {
    #[account(mut)]
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [b"book", market.key().as_ref()], bump = book.bump, has_one = market)]
    pub book: Account<'info, Book>,
    #[account(mut, seeds = [b"trader", market.key().as_ref(), bid_trader.owner.as_ref()], bump = bid_trader.bump)]
    pub bid_trader: Account<'info, Trader>,
    #[account(mut, seeds = [b"trader", market.key().as_ref(), ask_trader.owner.as_ref()], bump = ask_trader.bump)]
    pub ask_trader: Account<'info, Trader>,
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
    #[msg("Those orders do not cross.")]
    NoCross,
    #[msg("Trader account does not own that order.")]
    Trader,
}
