# Handoff docs: project skill + README deploy facts

Later agents must not re-clone the UI, regenerate program ids, re-download platform-tools, call the third-party program, or print `SOLANA_PAYER_KEY`. Put the current truth in a project skill and on the README.

## Steps

1. Add `.cursor/skills/bagwork-project-state/SKILL.md` so Cursor auto-loads this context (clone, Solana, deploy, “continue”, pickup). Keep it short: hard rules, what is already done, pointers.
2. Add `.cursor/skills/bagwork-project-state/project-state.md` as the full write-up: product split, files, Neon/chain, Windows SBF, live program ids, mint, e2e results, gaps, do-not-redo list.
3. Replace the stale “placeholder vault / install CLIs” paragraph in the root `README.md` with a **Devnet deployment** section (ids, mint, explorer txs, `chain.ready`, Windows build script, QUIC vs public RPC).
4. Align `programs/README.md` with the same live ids and the working deploy script.
5. Set `NEXT_PUBLIC_USDC_MINT` in `.env.example` to the faucet-owned test mint (public). Do not copy payer secrets, seed phrases, or Privy app secrets into any of these files.

## Out of scope

No new deploys, no commits unless asked, no rewrite of `PLAN.md` beyond a one-line pointer if it still says paper-only.
