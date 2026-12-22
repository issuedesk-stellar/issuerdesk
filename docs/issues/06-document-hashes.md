# Document hashes attached to a token

**Suggested complexity:** Medium

## Context

Issuers want to show which offering documents apply to a token without publishing the documents. A hash proves a file is unchanged.

## Current behaviour

IssuerDesk stores nothing about documents.

## What done looks like

- [ ] The overview offers **Attach a document hash**: the file is hashed with SHA-256 in the browser and never uploaded.
- [ ] The hash is recorded on chain as a data entry of the token admin's account (`manageData`, name `doc:<short label>`), one per transaction, with a warning that the label is public.
- [ ] The overview lists recorded hashes, and anyone can drop a file to check whether it matches one.
- [ ] A recorded hash can be removed by the admin.

## Files to look at

- `apps/web/app/token/[id]/page.tsx`
- `packages/sdk/src/chain.ts` (`submitClassic`)

## How to test

- Unit test the hashing and label validation (64-byte data entry limit).
- On testnet: attach, verify and remove a hash.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
