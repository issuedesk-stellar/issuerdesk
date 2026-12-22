# Transfer checker as an embeddable widget

**Suggested complexity:** High

## Context

Wallets and marketplaces could show why a transfer of a regulated token would fail before the user signs.

## Current behaviour

The checker is a page inside the console (`/token/[id]/check`).

## What done looks like

- [ ] A minimal route (for example `/embed/check`) takes token, from, to and amount as query parameters and shows the verdict and the failing check with its fix.
- [ ] It works in an `<iframe>`; the security headers in `next.config.ts` allow framing only for this route.
- [ ] It sends a `postMessage` with the result to the parent page, documented with an example HTML file.
- [ ] No wallet, no storage, no third-party requests besides the Stellar RPC.

## Files to look at

- `apps/web/app/token/[id]/check/page.tsx`
- `apps/web/next.config.ts`
- `packages/sdk/src/checker/`

## How to test

- Playwright test that loads the example HTML page with the widget and reads the posted result.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
