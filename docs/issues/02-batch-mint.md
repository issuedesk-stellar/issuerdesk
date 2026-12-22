# Batch mint with automatic splitting by network limits

**Suggested complexity:** High

## Context

Initial distributions mint to many investors at once. Each mint is one contract call, and a long list needs to be checked, sequenced and resumable.

## Current behaviour

The operations page mints to one wallet per dialog. Each mint is simulated before signing.

## What done looks like

- [ ] A list of `wallet,amount` (pasted or CSV) can be entered on the operations page.
- [ ] Every row is checked with `checkTransfer` (operation `mint`) before signing; refused rows show the failing check and its fix and are excluded.
- [ ] Rows that pass become one mint per transaction, run in sequence with progress, and the run can be stopped and continued.
- [ ] A mint is never sent twice: each submitted mint is recorded with its transaction hash in browser storage, and continuing skips recorded rows.
- [ ] The total supply after the batch is shown before signing and compared with the supply limit module, if one is registered.
- [ ] A result CSV (wallet, amount, status, transaction hash) can be downloaded.

## Files to look at

- `apps/web/app/token/[id]/operations/page.tsx`
- `packages/sdk/src/checker/check.ts`
- `packages/sdk/src/calls.ts`
- `packages/sdk/src/deploy/runner.ts`

## How to test

- SDK or web unit tests for list parsing and the skip-recorded-rows logic.
- On the local network: mint to three wallets where one is not registered; two succeed, one is excluded with error 321 explained.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
