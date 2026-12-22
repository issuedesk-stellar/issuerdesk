# Keyboard and screen reader review

**Suggested complexity:** Medium

## Context

Issuers must be able to use the console with a keyboard and assistive technology.

## Current behaviour

Pages use labelled fields, focus moves into dialogs and Escape closes them, but there has been no full review.

## What done looks like

- [ ] Every page is used end to end with the keyboard only, and with a screen reader (VoiceOver or NVDA); findings are listed in the pull request.
- [ ] Focus is trapped in dialogs and returned to the opening button on close.
- [ ] Status changes (simulation results, plan progress) are announced.
- [ ] An automated check (for example axe with Playwright) runs in CI on the main pages.

## Files to look at

- `apps/web/components/confirm.tsx`
- `apps/web/components/plan-runner.tsx`
- `apps/web/components/ui.tsx`
- `apps/web/e2e/`

## How to test

- The automated accessibility test passes in CI.
- Manual keyboard run of deploy, onboard and transfer.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
