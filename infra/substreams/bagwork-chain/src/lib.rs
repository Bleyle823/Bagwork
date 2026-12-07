mod decode;
mod db;

mod pb;

use substreams::errors::Error;
use substreams_solana::b58;
use substreams_solana::pb::sf::solana::r#type::v1::Block;

use decode::{Ix, PROGRAM_COMBO, PROGRAM_MARKETS, PROGRAM_VAULT, decode_success, instruction_name};
use pb::bagwork::chain::v1::{Events, FailedInstruction};

const VAULT_PROGRAM: [u8; 32] = b58!("GcBMHUDbcZVVqQ1bgmtoy7ghmEtJAATS4kS8v2s6xifv");
const MARKETS_PROGRAM: [u8; 32] = b58!("GHdTxQepFjVLxztDxJtaVAmaygtmafZ9KzrJ5RfDk6A7");
const COMBO_PROGRAM: [u8; 32] = b58!("6w31dMzEYoqeMFSbFdBrfHbNArwUZPCYQjKLaPAfdhJa");

#[substreams::handlers::map]
fn map_events(_params: String, block: Block) -> Result<Events, Error> {
    let mut events = Events::default();
    events.slot = block.slot;

    for trx in block.transactions.iter() {
        let failed = !trx.is_successful();
        let error_text = if failed {
            trx.meta
                .as_option()
                .and_then(|meta| {
                    meta.log_messages
                        .iter()
                        .rev()
                        .find(|line| line.contains("Error") || line.contains("failed"))
                        .cloned()
                })
                .unwrap_or_else(|| "transaction failed".to_string())
        } else {
            String::new()
        };
        let signature = trx.id();

        for (index, ix) in trx.walk_instructions().enumerate() {
            let program = program_kind(ix.program_id());
            let Some(program) = program else { continue };
            let accounts = ix.accounts().iter().map(|account| account.to_string()).collect::<Vec<_>>();
            let data = ix.data().as_slice();
            let parsed = Ix {
                slot: block.slot,
                signature: &signature,
                index: index as u32,
                data,
                accounts: &accounts,
            };
            if failed {
                events.failures.push(FailedInstruction {
                    slot: block.slot,
                    signature: signature.clone(),
                    instruction_index: index as u32,
                    program: program.to_string(),
                    instruction_name: instruction_name(program, data).unwrap_or("unknown").to_string(),
                    error_text: error_text.clone(),
                });
                continue;
            }
            decode_success(&mut events, program, &parsed);
        }
    }

    if is_empty(&events) {
        substreams::skip_empty_output();
    }
    Ok(events)
}

#[substreams::handlers::map]
fn db_out(events: Events) -> Result<substreams_database_change::pb::sf::substreams::sink::database::v1::DatabaseChanges, Error> {
    Ok(db::write(events))
}

fn program_kind(program_id: impl AsRef<[u8]>) -> Option<&'static str> {
    let program_id = program_id.as_ref();
    if program_id == VAULT_PROGRAM {
        Some(PROGRAM_VAULT)
    } else if program_id == MARKETS_PROGRAM {
        Some(PROGRAM_MARKETS)
    } else if program_id == COMBO_PROGRAM {
        Some(PROGRAM_COMBO)
    } else {
        None
    }
}

fn is_empty(events: &Events) -> bool {
    events.vault_opens.is_empty()
        && events.vault_faucets.is_empty()
        && events.vault_deposits.is_empty()
        && events.vault_withdraws.is_empty()
        && events.vault_locks.is_empty()
        && events.vault_cash_outs.is_empty()
        && events.vault_settles.is_empty()
        && events.market_initializes.is_empty()
        && events.market_open_traders.is_empty()
        && events.market_deposits.is_empty()
        && events.market_withdraws.is_empty()
        && events.market_place_orders.is_empty()
        && events.market_matches.is_empty()
        && events.market_mint_sets.is_empty()
        && events.market_resolves.is_empty()
        && events.market_redeems.is_empty()
        && events.combo_open_vaults.is_empty()
        && events.combo_funds.is_empty()
        && events.combo_opens.is_empty()
        && events.combo_settles.is_empty()
        && events.failures.is_empty()
}
