# Dividend distribution in USDC

**Suggested complexity:** High

## Context

Issuers of income-producing assets pay holders pro rata. Holders need a USDC trustline, and the amounts must be traceable.

## Current behaviour

The wallet menu shows XLM and USDC balances and offers **Add USDC** when there is no trustline (`packages/sdk/src/assets.ts`). There is no distribution feature.

## What done looks like

- [ ] A new page or section computes each holder's share of a USDC amount from token balances at a chosen ledger, using the audit log (`fetchLog`) to rebuild balances.
- [ ] Holders without a USDC trustline are listed and excluded, with an explanation.
- [ ] Rounding uses integer arithmetic (`bigint`); the remainder is shown and stays with the issuer.
- [ ] Payments are USDC transfers through the USDC Stellar Asset Contract, one per transaction, resumable without paying anyone twice.
- [ ] A CSV report (holder, balance, share, amount, transaction hash) can be downloaded.
- [ ] The page says clearly that this is a payment tool, not tax or legal advice.

## Files to look at

- `packages/sdk/src/assets.ts`
- `packages/sdk/src/events.ts`
- `apps/web/components/wallet-balances.tsx`

## How to test

- Unit tests for the pro-rata computation (rounding, zero balances, frozen balances included or not, as decided and documented).
- On testnet: distribute a small USDC amount to two holders with trustlines and one without.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
