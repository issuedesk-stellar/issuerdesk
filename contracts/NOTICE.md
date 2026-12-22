# Notice: third-party contracts

The contracts in this folder, except `integration-tests/`, are copied from
[OpenZeppelin/stellar-contracts](https://github.com/OpenZeppelin/stellar-contracts)
at tag **`v0.8.0`** (commit `ddc327eb92d63709436da3a8455f641c2d5476c5`), directory
`examples/rwa`. They are licensed under the MIT License, Copyright (c) 2024
OpenZeppelin. The full upstream licence text is in
[`LICENSE-OpenZeppelin`](./LICENSE-OpenZeppelin).

The contract libraries they use (`stellar-tokens`, `stellar-access`,
`stellar-contract-utils`, `stellar-macros`) are the same release, version
`0.8.0`, taken from crates.io. They are not copied.

## Copied directories

| Directory | Upstream path |
|---|---|
| `claim-topics-and-issuers/` | `examples/rwa/claim-topics-and-issuers` |
| `claim-issuer/` | `examples/rwa/claim-issuer` |
| `identity/` | `examples/rwa/identity` |
| `identity-registry/` | `examples/rwa/identity-registry` |
| `identity-verifier/` | `examples/rwa/identity-verifier` |
| `compliance/` | `examples/rwa/compliance` |
| `token/` | `examples/rwa/token` |
| `compliance-country-allow/` | `examples/rwa/compliance-country-allow` |
| `compliance-country-restrict/` | `examples/rwa/compliance-country-restrict` |
| `compliance-initial-lockup-period/` | `examples/rwa/compliance-initial-lockup-period` |
| `compliance-max-balance/` | `examples/rwa/compliance-max-balance` |
| `compliance-supply-limit/` | `examples/rwa/compliance-supply-limit` |
| `compliance-time-transfers-limits/` | `examples/rwa/compliance-time-transfers-limits` |
| `compliance-transfer-allow/` | `examples/rwa/compliance-transfer-allow` |

Not copied: `examples/rwa/sign-claim` (a native signing tool). IssuerDesk signs
claims in TypeScript instead (`packages/sdk/src/claims.ts`), and a test checks
that signer against a vector the real claim issuer contract accepts.

## Every change made

1. **`Cargo.toml` of each copied crate:** `crate-type = ["cdylib"]` became
   `crate-type = ["cdylib", "rlib"]`, so that `integration-tests/` can link the
   contracts natively. The WASM output is unchanged.
2. **Workspace `Cargo.toml` (repository root):** new file. It pins
   `soroban-sdk = "28.0.0"` and the four OpenZeppelin libraries to `=0.8.0`
   from crates.io, where upstream uses path dependencies inside its own
   workspace. The release profile is copied unchanged from upstream.
3. **Formatting:** upstream formats with nightly-only rustfmt options. This
   repository uses stable rustfmt (`rustfmt.toml` at the root). Running
   `cargo fmt` produced no change to the copied Rust sources.

No `.rs` file under the copied directories differs from upstream. You can
check this with:

```bash
git clone --depth 1 --branch v0.8.0 https://github.com/OpenZeppelin/stellar-contracts /tmp/oz
diff -r --exclude Cargo.toml /tmp/oz/examples/rwa/token contracts/token
```

## Added by IssuerDesk

`integration-tests/` is original to this repository (MIT, same licence as the
rest of IssuerDesk). It deploys the complete stack in the Soroban test
environment, runs the main user flow, and generates the transfer-checker
fixtures and the claim-signing test vector used by the TypeScript tests.

No lens contract was added; see `docs/DECISIONS.md` (D-007) for the
measurement behind that choice.
