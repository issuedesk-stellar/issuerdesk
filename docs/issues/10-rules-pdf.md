# Export rules as a readable PDF

**Suggested complexity:** Medium

## Context

Compliance teams review rules on paper. A readable export of what is enforced on chain helps that review.

## Current behaviour

Rules are shown on the rules page only.

## What done looks like

- [ ] A **Download PDF** action on the rules page produces a document with the token, every module with its plain description, hooks and current settings, contract addresses, the ledger it was read at, and the testnet / not-legal-advice notice.
- [ ] Generated in the browser, with no server.
- [ ] Values match the page exactly (shared formatting code).

## Files to look at

- `apps/web/app/token/[id]/rules/page.tsx`
- `packages/sdk/src/kinds.ts`

## How to test

- Generate the PDF for the demo token and check every setting against the rules page.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
