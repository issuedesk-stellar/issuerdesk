# Resource cost table for each operation

**Suggested complexity:** Medium

## Context

Issuers want to know what each operation costs in fees and resources before planning a deployment or a batch.

## Current behaviour

Costs are only visible in the wallet when signing.

## What done looks like

- [ ] A script simulates each operation (deploy of each contract, onboarding, mint, transfer with all seven rules, freeze, recovery, rule changes) on the local network or testnet and records fee, CPU instructions, memory, read and write bytes.
- [ ] Results are written to `docs/COSTS.md` with the date, network and protocol version.
- [ ] The wizard shows the estimated total fee before signing, from a live simulation.

## Files to look at

- `packages/sdk/src/chain.ts`
- `packages/sdk/src/deploy/plan.ts`
- `packages/cli/src/`

## How to test

- Run the script on the local network and check that the totals match the fees charged in a real run.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
