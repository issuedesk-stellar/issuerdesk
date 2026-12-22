# Batch investor import from CSV with a dry run

**Suggested complexity:** High

## Context

Issuers onboard investors in groups, often dozens at a time after a subscription round. Doing them one by one in the browser is slow and error-prone.

## Current behaviour

The investors page (`/token/[id]/investors`) onboards one wallet at a time: it builds `onboardingSteps` for one wallet, signs one proof per required topic with the issuer key, and runs the plan with `PlanRunner`.

## What done looks like

- [ ] A CSV with columns `wallet,country,relation,valid_days` can be chosen on the investors page; the file never leaves the browser.
- [ ] A dry run validates every row (address format, numeric country 1–999, relation, days) and checks on chain which wallets are already registered, before anything is signed.
- [ ] The dry run shows a table: row, wallet, status (new / already registered / invalid with reason) and the number of transactions.
- [ ] Running the import builds one combined plan from `onboardingSteps` for each new wallet and runs it with `PlanRunner`, so it resumes after a refresh or a failed transaction without repeating steps.
- [ ] Rows with errors are skipped and listed; a CSV of the results can be downloaded.
- [ ] No names or other personal columns are accepted: unknown columns are rejected with a message explaining why.

## Files to look at

- `apps/web/app/token/[id]/investors/page.tsx`
- `packages/sdk/src/investors.ts`
- `packages/sdk/src/claims.ts`
- `apps/web/components/plan-runner.tsx`

## How to test

- Unit test a new CSV parser in `apps/web/lib/` (valid rows, bad addresses, extra columns, duplicates).
- SDK test with `FakeChain`: a plan for three wallets where one is already registered skips that one.
- Extend `apps/web/e2e/main-flow.spec.ts` or add a spec that imports two wallets from a CSV on the local network.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
