# Transfer checker HTTP example for exchanges

**Suggested complexity:** Medium

## Context

Exchanges and custodians want to check transfers from their back end. IssuerDesk has no server, but the SDK can run in one.

## Current behaviour

The checker runs in the browser and in the CLI (`issuerdesk check --json`).

## What done looks like

- [ ] An `examples/check-server` folder with a small Node HTTP server (no framework or a minimal one) exposing `POST /check` that calls `checkTransfer` and returns JSON.
- [ ] Input validation (addresses, amount as a decimal string) and clear error responses.
- [ ] README with run instructions and an example request and response from testnet.
- [ ] Not deployed by this project; documented as an example.

## Files to look at

- `packages/sdk/src/checker/check.ts`
- `packages/cli/src/commands/check.ts`

## How to test

- A test that starts the server against the local network and checks one allowed and one refused transfer.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
