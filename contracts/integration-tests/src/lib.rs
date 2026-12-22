//! Integration tests for the IssuerDesk contract stack.
//!
//! * [`stack`] deploys the complete OpenZeppelin v0.8.0 RWA stack (all seven
//!   contracts and all seven compliance modules) in the Soroban test
//!   environment, wired exactly as `examples/rwa/README.md` describes.
//! * `main_flow` runs the product's main user flow against it.
//! * `checker_cases` builds one scenario per refusal reason, reads the state
//!   the IssuerDesk transfer checker reads, runs the real transfer or mint, and
//!   writes both to `packages/sdk/test/fixtures/checker-cases.json`. The
//!   TypeScript test suite replays those readings through the checker and
//!   asserts that its prediction matches the real contract result.
//! * `signing_vector` writes a claim-signing test vector that the claim issuer
//!   contract accepts, so the TypeScript signer can be checked byte for byte.
//!
//! Fixtures are compared, not rewritten, unless `UPDATE_FIXTURES=1` is set.
//! CI therefore fails when the contracts and the fixtures drift apart.

#[cfg(test)]
mod checker_cases;
#[cfg(test)]
mod fixtures;
#[cfg(test)]
mod main_flow;
#[cfg(test)]
mod reader;
#[cfg(test)]
mod signing_vector;
#[cfg(test)]
mod stack;
