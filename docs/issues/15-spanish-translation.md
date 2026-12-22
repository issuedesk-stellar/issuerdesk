# Spanish translation

**Suggested complexity:** Medium

## Context

Many Stellar ecosystem users work in Spanish. The console's text is plain English today.

## Current behaviour

All text is in English, written inline in the components.

## What done looks like

- [ ] A small translation layer (no heavy framework required) with English and Spanish messages.
- [ ] A language switch in the header, remembered in browser storage.
- [ ] Every page, dialog, error message and the docs page translated; the legal and testnet notices reviewed by a native speaker.
- [ ] Contract error explanations from the SDK translated too.

## Files to look at

- `apps/web/app/`
- `apps/web/components/`
- `packages/sdk/src/errors.ts`

## How to test

- A test that fails when a message key is missing in Spanish.
- Run the end-to-end test in both languages.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
