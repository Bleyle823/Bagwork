# Restore frontend and sync Neon

Frontend files are still on disk (uncommitted Totalis-clone UI). The empty board after the Neon cutover is almost certainly **no catalog in the new database**, or **listQuestions throwing and the markets page swallowing it**.

## Order of work

1. Count Neon rows (`questions`, `outcomes`, `accounts`) and capture the real `/markets` error.
2. Confirm UI files are intact (`board`, `shell`, `combo-screen`, `chart`, `ticket`, purple tokens). Restore from git only if a file was actually reverted.
3. Ensure house account + venue sync write into Neon (same `writeMarkets` path the app already uses).
4. Stop hiding DB errors on `/markets` so an empty board cannot look like a missing frontend.
5. End-to-end: home, markets (UCL + All Markets), combo, sign-in, faucet, single, two-leg parlay, portfolio.
