# Token holder list with concentration chart

**Suggested complexity:** Medium

## Context

Issuers and auditors need to see who holds how much, and how concentrated holdings are.

## Current behaviour

The investors page lists registered wallets from registry events; balances are shown only when one wallet is opened.

## What done looks like

- [ ] A holder list shows every wallet with a non-zero balance (rebuilt from transfer, mint and burn events, then confirmed with `balance`), with share of supply and frozen amount.
- [ ] A chart shows the share held by the top 1, 5 and 10 holders, with a text alternative for screen readers.
- [ ] The list states the ledger it was built at and from which ledger the log is complete.
- [ ] CSV export.

## Files to look at

- `apps/web/lib/investors.ts`
- `packages/sdk/src/events.ts`
- `apps/web/app/token/[id]/investors/page.tsx`

## How to test

- Unit test rebuilding balances from a list of events.
- Check on the demo token: balances add up to the total supply of 1,500.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
