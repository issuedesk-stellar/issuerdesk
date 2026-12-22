# Decisions

Choices made while building IssuerDesk, with the reason for each. New
decisions are added at the end; a decision that is replaced stays here, marked
as replaced, with a link to the one that replaces it.

## D-001: Contracts are the OpenZeppelin v0.8.0 examples, unchanged

The `contracts/` folder holds the `examples/rwa` contracts from
OpenZeppelin/stellar-contracts tag `v0.8.0`. Their `.rs` files are not
modified, so anyone can diff them against upstream (see
[`contracts/NOTICE.md`](../contracts/NOTICE.md)). The libraries they use
(`stellar-tokens`, `stellar-access`, `stellar-contract-utils`,
`stellar-macros` 0.8.0, `soroban-sdk` 28) come from crates.io, pinned
exactly, instead of being copied.

Why: an issuer console is only useful if it runs the contracts people
actually review. Copying the libraries would mean maintaining a fork.

## D-002: Contract crates are also built as `rlib`

Each copied `Cargo.toml` changes `crate-type = ["cdylib"]` to
`["cdylib", "rlib"]`. This is the only change to upstream files.

Why: `contracts/integration-tests` links every contract natively to deploy
the full stack in the Soroban test environment. The WASM output is the same.

## D-003: Stable rustfmt and a pinned Rust 1.91.1

Upstream formats with nightly-only rustfmt options. This repository uses
stable rustfmt; running it changed nothing in the copied sources. The
toolchain is pinned to 1.91.1 in `rust-toolchain.toml` because Stellar CLI
30.1.0 refuses to build with 1.91.0.

## D-004: Compiled WASM is committed and checked in CI

`packages/sdk/wasm/*.wasm` and `packages/sdk/src/wasm-hashes.ts` are produced
by `scripts/build-contracts.sh` and committed. CI rebuilds them with the
Stellar CLI (`--check`) and fails if any byte differs.

Why: the browser deploys contracts by uploading this WASM, and the health
check compares on-chain code hashes with these hashes. Committing them lets
the web app build without Rust, and the CI check proves they come from the
sources.

## D-005: Deterministic addresses make deployment resumable

Every contract is deployed with salt
`sha256("issuerdesk/v1/<deploymentId>/<key>")`, so its address is known
before anything is sent. Each step of a plan has an on-chain check
(`isDone`), and the runner checks before it submits. A deployment that
stopped at any step continues from there, and running it again never deploys
or configures anything twice. The browser stores only the settings and
transaction hashes (`lib/deployments.ts`), never keys.

## D-006: The deployer holds the manager role during setup

Setup needs both the admin and the manager role (binding, registering
modules, configuring them). The wizard uses the connected wallet for both, so
one wallet signs every step. Other operators can be granted the manager role
afterwards.

Why: with two different wallets, resuming would need both present at every
step.

## D-007: No lens contract

The spec allows a small read-only contract that returns many values in one
call, only if measurements show the pages need it. Measured from this
container on 2026-12-22 against the public testnet RPC
(`soroban-testnet.stellar.org`), with the demo token and all seven rule
modules, three runs each:

| Operation | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| `discoverToken` (overview, health check, 13 contracts) | 1276 ms | 995 ms | 988 ms |
| `checkTransfer` (read state, evaluate, simulate) | 838 ms | 958 ms | 800 ms |

Reads run in parallel, so one round trip per contract is fast enough. A lens
contract would be one more unaudited contract to deploy and keep alive, for
about a second saved. Not added.

## D-008: Checker test cases come from the real contracts

`contracts/integration-tests/src/checker_cases.rs` builds each case (frozen,
partial freeze, paused, expired proof, untrusted issuer, wrong country,
lock-up, balance limit, supply limit, time limit, and more) in the Soroban
test environment, records the state the checker reads and the contract's real
result, and writes `packages/sdk/test/fixtures/checker-cases.json`. The
TypeScript checker must agree with every case, and the Rust test fails if
the committed fixture goes stale. The same file generates the claim-signing
vector that the TypeScript signer is tested against.

Why: the expected results are the contracts' own, not a second opinion
written by hand.

## D-009: The simulation is the final answer

The checker explains each check from state it reads, then simulates the real
call. The verdict shown is always the simulation's. If the two disagree, the
page says the explanation may be incomplete. Modules IssuerDesk does not
know are reported as "unknown", never as passed.

## D-010: Next.js on Vercel, with no server code

The web app has no API routes, no server actions and no secrets. Every
network call goes from the browser to the Stellar RPC. Pages are client
components; the production build is the standard `next build`.

Why: an issuer's keys and investor data must never pass through a server
IssuerDesk runs. With no server code there is nothing to leak or keep up.

## D-011: Keys are held in memory only

- The admin signs through a browser wallet (Stellar Wallets Kit), or on
  testnet with a key created in the tab (funded by Friendbot) or pasted in.
  Pasted and created keys live only in the tab's memory and are gone on
  reload; the user can download one explicitly.
- The issuer key that signs proofs is a separate Ed25519 key, generated in
  the tab. It can be downloaded only as a password-encrypted file
  (PBKDF2-SHA256, 310 000 iterations, AES-256-GCM) and loaded back from it. It is
  never sent anywhere or written to browser storage.

The in-memory key is also what the Playwright tests use, so they sign real
transactions without a browser extension.

## D-012: Numeric country codes

Countries are entered and shown as numeric ISO 3166-1 codes (840, 276, 76),
which is what the contracts store. Showing country names needs a reviewed
code list and is left as a starter issue.

## D-013: Modules are identified by `name()` and by code hash

Discovery reads `get_modules_for_hook` from the compliance contract, calls
`name()` on each module and compares the module's on-chain WASM hash with the
hashes IssuerDesk builds. A module with a known name and a matching hash is
treated as that module. Any other module is listed as unknown.

## D-014: Storage TTL is extended 14 days at a time, code two entries per transaction

New testnet contracts live about seven days. `extend-ttl` (CLI) and the
overview button extend the instances in one transaction and the code entries
two per transaction: extending 30 code entries for 30 days in one
transaction asked for a fee above the uint32 limit (6 494 521 362 stroops).
A scheduled workflow keeps the demo token alive.

## D-015: Reasons for operations stay in the browser

The contracts take no "reason" argument. The reason typed in a confirm dialog
is kept in `localStorage` next to the transaction hash, shown in the log, and
added to the CSV export only if the user asks. The dialog warns not to type
personal data.

## D-016: The log says from which ledger it is complete

The audit log is built only from contract events. Stellar RPC keeps events
for about seven days, so the page states the first ledger (and date) from
which it is complete. For the demo token, a scheduled workflow runs
`issuerdesk log-export` and commits `deployments/testnet-log.json`, and the
page joins that file with live events so the demo log is complete from its
first deployment.

## D-017: The investor list comes from registry events

The identity registry has no "list all" call. The investors page rebuilds
the list from `identity_stored`, `identity_unstored` and `identity_recovered`
events, says from which ledger it is complete, and lets the user look up any
wallet directly.

## D-018: CI end-to-end tests run on a local network

Playwright runs against `stellar/quickstart --local` in CI, so tests are
repeatable and do not depend on testnet uptime or Friendbot limits. Tests
against the live testnet demo token run in a separate scheduled workflow.

## D-019: One contract call per transaction

Every transaction holds one contract call, as the spec asks. Plans show the
full list before the first signature.

## D-020: Adding a rule to a live token loads existing balances first

The maximum-balance and supply-limit modules keep their own totals. Added to
a token that already has holders, they would refuse later transfers (392).
The rules page therefore loads every identity's current balance (or the
current supply) into the module before turning it on, and refuses to start
if the holders found in the log do not add up to the total supply.
