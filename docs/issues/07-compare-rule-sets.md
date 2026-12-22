# Side-by-side comparison of two rule sets

**Suggested complexity:** Medium

## Context

Issuers with several tokens, or reviewing a copy of a token, need to see how their rules differ.

## Current behaviour

Each token's rules page shows that token's modules and settings only.

## What done looks like

- [ ] A page takes two token addresses and shows their modules side by side: present or missing, hooks, and settings (countries, limits, windows, lock-up).
- [ ] Differences are highlighted; unknown modules are shown as unknown.
- [ ] Works without a wallet.

## Files to look at

- `packages/sdk/src/discovery.ts`
- `apps/web/app/token/[id]/rules/page.tsx`

## How to test

- Unit test a pure function that diffs two discovery results.
- Compare the testnet demo token with a token deployed by the wizard.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
