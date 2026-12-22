# Proof expiry calendar

**Suggested complexity:** Medium

## Context

Proofs expire. When an investor's proof expires, transfers to and from that wallet are refused with error 304, often by surprise.

## Current behaviour

The investors page shows each wallet's proofs with their expiry when you open one investor. There is no overview of upcoming expiries.

## What done looks like

- [ ] A view lists every registered investor's proofs, sorted by expiry, with those expiring within 30 days highlighted and expired ones marked.
- [ ] Each row links to the investor and offers re-signing a proof (reusing the onboarding proof signer).
- [ ] An `.ics` calendar file with one event per expiry can be downloaded.
- [ ] Loading, empty and error states are handled.

## Files to look at

- `apps/web/app/token/[id]/investors/page.tsx`
- `apps/web/lib/investors.ts`
- `packages/sdk/src/claims.ts`

## How to test

- Unit test the sorting and the `.ics` output.
- Check on the testnet demo token: three investors with proofs valid until 2027-12-22.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
