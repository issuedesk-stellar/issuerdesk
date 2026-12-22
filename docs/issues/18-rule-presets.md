# Sample rule presets with sources

**Suggested complexity:** Medium

## Context

New issuers do not know where to start with rules. Examples help, if they are clearly examples.

## Current behaviour

The wizard starts with a country allow list and no other rules.

## What done looks like

- [ ] The wizard offers a few presets (for example: single-country allow list with a lock-up; maximum balance with a time-based limit) that fill in the rules form.
- [ ] Each preset explains its purpose in plain words and links to a public source that motivated it.
- [ ] Each preset is labelled as an example, not legal advice, and can be edited before deploying.
- [ ] Presets live in one data file with a test that they all pass `validateModule`.

## Files to look at

- `apps/web/app/deploy/page.tsx`
- `apps/web/components/module-form.tsx`
- `packages/sdk/src/deploy/config.ts`

## How to test

- Unit test that every preset is valid.
- Deploy one preset on the local network.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
