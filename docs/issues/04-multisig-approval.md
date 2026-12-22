# Multi-signature approval for dangerous actions

**Suggested complexity:** High

## Context

A forced transfer, burn or recovery by a single key is a risk. Stellar accounts support multiple signers with thresholds, so a second person can approve.

## Current behaviour

Dangerous actions ask for the address to be typed again and a reason, then the connected wallet signs and submits immediately (`components/confirm.tsx`).

## What done looks like

- [ ] When the admin account needs more signatures than the connected wallet provides (read from the account's thresholds and signers), the dialog offers **Prepare for approval** instead of submitting.
- [ ] Prepare simulates, assembles and exports the transaction XDR with a readable summary (action, wallet, amount, reason).
- [ ] A second screen imports the XDR, shows the decoded summary, and lets another signer add a signature; when the threshold is met it can be submitted.
- [ ] The decoded summary is generated from the XDR itself, not from text passed along with it.
- [ ] Docs explain how to set up a multisig admin account on testnet.

## Files to look at

- `apps/web/components/confirm.tsx`
- `packages/sdk/src/chain.ts`
- `packages/sdk/src/signer.ts`

## How to test

- Unit test: decoding an exported XDR gives back the same action summary.
- On the local network: an admin account with two signers and medium threshold 2 completes a burn only after both sign.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before opening the pull request. Testnet only; no personal data.
