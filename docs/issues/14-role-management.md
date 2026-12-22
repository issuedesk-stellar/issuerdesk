# Role management page

**Suggested complexity:** Medium

## Context

After deployment the deployer holds every role. Issuers need to give the manager role to operators and remove it, and to see who holds what.

## Current behaviour

Pages show which role each action needs and whether the connected wallet has it. There is no way to grant or revoke roles in the app.

## What done looks like

- [ ] A page lists, for the token, compliance, identity registry, claim topics contract and each module: the admin and the accounts with the manager role (from `role_granted` / `role_revoked` events, confirmed on chain).
- [ ] The admin can grant and revoke the manager role, with a summary and typed confirmation for revocations.
- [ ] Revoking your own last manager role warns before signing.
- [ ] Each change is one transaction and is simulated before signing.

## Files to look at

- `packages/sdk/src/roles.ts`
- `packages/sdk/src/calls.ts`
- `apps/web/lib/token.tsx`

## How to test

- SDK tests with `FakeChain` for granting and revoking.
- On the local network: grant the manager role to a second key, mint with it, revoke it, and see the mint button disabled.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
