# Country picker with ISO names

**Suggested complexity:** Medium

## Context

Typing numeric ISO 3166-1 codes (840, 276, 76) is error-prone. See decision D-012.

## Current behaviour

Countries are entered and shown as numbers everywhere: onboarding, the rules page and the wizard.

## What done looks like

- [ ] A searchable country picker shows names and numeric codes, from a reviewed ISO 3166-1 list committed with its source.
- [ ] It is used in onboarding, rules and the wizard; numbers are still accepted.
- [ ] Country codes on rules, investor status and the checker show the name next to the number.
- [ ] It works by keyboard and with a screen reader.

## Files to look at

- `apps/web/components/module-form.tsx`
- `apps/web/app/token/[id]/investors/page.tsx`
- `apps/web/app/token/[id]/rules/page.tsx`

## How to test

- Unit test the list (no duplicate codes, all codes 1–999).
- Keyboard-only run through onboarding.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
