# Architecture

IssuerDesk has no server code. A browser (or the CLI) talks to a Stellar RPC
node and to the user's wallet. Everything else is a library.

```
            ┌───────────────────────────┐      ┌────────────────────────┐
 browser    │ apps/web (Next.js, static │      │ Stellar Wallets Kit,   │
            │ client components)        │─────▶│ or an in-memory testnet│
            └─────────────┬─────────────┘ sign │ key (D-011)            │
                          │                    └────────────────────────┘
            ┌─────────────▼─────────────┐
 library    │ packages/sdk               │◀──── packages/cli (Node)
            │ plans, discovery, checker, │
            │ events, claims, roles      │
            └─────────────┬─────────────┘
                          │ JSON-RPC (simulate, send, getLedgerEntries, getEvents)
            ┌─────────────▼─────────────┐
 network    │ Stellar testnet (or a      │  OpenZeppelin stellar-contracts v0.8.0
            │ local quickstart for tests)│  RWA examples, unchanged (contracts/)
            └───────────────────────────┘
```

## Repository

| Path | What it is |
|---|---|
| `contracts/` | The 14 OpenZeppelin RWA example contracts (see `contracts/NOTICE.md`). |
| `contracts/integration-tests/` | Full-stack tests in the Soroban test environment; generates the checker fixtures and the claim-signing vector. |
| `packages/sdk/` | TypeScript library used by the web app and the CLI. |
| `packages/sdk/wasm/` | WASM built by `scripts/build-contracts.sh`, with hashes in `src/wasm-hashes.ts`. |
| `packages/cli/` | `issuerdesk` command: `demo-setup`, `discover`, `check`, `extend-ttl`, `log-export`. |
| `apps/web/` | The console. |
| `deployments/` | `testnet.json` (the demo deployment, every address and hash) and `testnet-log.json` (saved events). |
| `scripts/` | Contract build and testnet deployment scripts. |

## The SDK

- **`chain.ts`**: the `ChainClient` interface and `RpcChain`. Reads go through
  simulation; writes simulate, assemble, sign and send one operation, and
  restore archived entries first when the simulation asks for it. Transient
  RPC errors (rate limits, gateway errors) are retried with backoff.
- **`calls.ts`**: one builder per contract function IssuerDesk calls, so
  argument encoding lives in one place.
- **`deploy/`**: a deployment is a list of `PlannedStep`s (upload, deploy or
  invoke), each with an `isDone(chain)` check. `runPlan` checks each step,
  skips the ones already on chain, and submits the rest one by one. Contract
  addresses come from deterministic salts (D-005), so a plan can be rebuilt
  from its settings at any time. `buildDeployPlan` deploys a whole token;
  `addModulePlan` adds one rule to a live token; `onboardingSteps` (in
  `investors.ts`) registers one investor.
- **`discovery.ts`**: from a token address, follows `compliance()`,
  `identity_verifier()`, the verifier's registry and claim-topics contract,
  the trusted issuers and every module on every hook. It checks each link in
  both directions, module bindings, storage TTL and code hashes, and returns
  findings with a severity, a plain description and a fix.
- **`checker/`**: `reader.ts` reads every value the contracts look at for one
  transfer or mint; `evaluate.ts` replays the contract logic in contract order
  and explains each check; `check.ts` runs the real simulation and compares.
  The simulation decides (D-009).
- **`events.ts`**: reads `getEvents` for all of a token's contracts (5
  filters of 5 contracts each), pages until the latest ledger, decodes each
  event into a plain summary and a category, filters, and exports CSV or a
  `LogFile`.
- **`claims.ts`**: signs proofs (claim scheme 101, Ed25519) exactly as the
  claim issuer contract verifies them. `keyfile.ts` encrypts the issuer key.
- **`roles.ts`**: which role each action needs and whether a wallet holds it.
- **`assets.ts`**: testnet USDC, trustline reads and the change-trust
  operation.

## The web app

All pages are client components. `lib/config.ts` creates one `RpcChain`.
`lib/token.tsx` loads discovery and the connected wallet's roles for every
`/token/[id]` page. Buttons that need a role are disabled with the reason when
the wallet lacks it. Every operation goes through `ConfirmDialog`, which shows
a summary and the role, simulates the call as the wallet, and (for dangerous
actions) asks for the address again before signing.

The demo token's deployment and saved log are copied from `deployments/` into
the build by `scripts/sync-demo.mjs`, together with the WASM used by the
wizard (verified against its hash before upload).

| Route | Purpose |
|---|---|
| `/` | Introduction, the demo token, open a token by address. |
| `/deploy` | The deployment wizard. |
| `/token/[id]` | Overview: token, identity and rules summary, health check, contracts and TTL. |
| `/token/[id]/investors` | Registered investors, wallet status, onboarding. |
| `/token/[id]/rules` | Rule modules: settings, changes, add and remove. |
| `/token/[id]/check` | Transfer checker. |
| `/token/[id]/operations` | Send, mint, burn, freeze, partial freeze, forced transfer, recovery, pause. |
| `/token/[id]/log` | Audit log with filters and CSV export. |
| `/docs` | How regulated tokens and IssuerDesk work. |

## Tests

| Layer | Where | What |
|---|---|---|
| Contracts | `contracts/*/src/test.rs` | Upstream tests. |
| Full stack | `contracts/integration-tests` | Main flow, 26 checker cases against the real contracts, signing vector. |
| SDK | `packages/sdk/test` | Deployment resume after every step, discovery for each missing binding, checker cases, role checks, proof signing, events, retries. Runs on an in-memory fake chain. |
| SDK live | `packages/sdk/test/live` | Deployment and checker against a real network (local in CI, testnet on a schedule). |
| Web | `apps/web/lib/*.test.ts`, `apps/web/e2e` | Unit tests; Playwright end-to-end tests on a local network. |
