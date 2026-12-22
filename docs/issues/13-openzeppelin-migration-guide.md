# Migration guide for the next OpenZeppelin release

**Suggested complexity:** High

## Context

IssuerDesk is pinned to stellar-contracts v0.8.0. When OpenZeppelin publishes the next RWA release, issuers and this project need to know what changes.

## Current behaviour

Contracts, the checker and discovery assume the v0.8.0 interfaces and errors.

## What done looks like

- [ ] A `docs/MIGRATION-<version>.md` comparing v0.8.0 with the new release: changed functions, events, errors, storage keys and module behaviour, with links to the upstream diff.
- [ ] A list of what breaks in IssuerDesk (calls, checker logic, event decoding, discovery) with file references.
- [ ] A branch or draft pull request that copies the new examples, rebuilds them, and regenerates the checker fixtures, showing which TypeScript tests fail.
- [ ] Only facts read from the upstream release, no guesses.

## Files to look at

- `contracts/NOTICE.md`
- `contracts/integration-tests/`
- `packages/sdk/src/checker/evaluate.ts`
- `packages/sdk/src/events.ts`

## How to test

- `cargo test --workspace` and `pnpm test` on the migration branch, with the failures listed in the guide.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
