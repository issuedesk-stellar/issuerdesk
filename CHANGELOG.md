# Changelog

All notable changes are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). IssuerDesk has not
made a release yet.

## [Unreleased]

### Added

- The 14 OpenZeppelin stellar-contracts v0.8.0 RWA example contracts, built
  with Stellar CLI 30.1.0, with their upstream tests and a full-stack
  integration test.
- SDK: resumable deployment plans, token discovery and health check, a
  transfer checker that explains every check and confirms by simulation,
  investor onboarding with Ed25519 proofs, role checks, audit log from chain
  events with CSV export, TTL extension, USDC trustline helpers.
- CLI: `demo-setup`, `discover`, `check`, `extend-ttl`, `log-export`.
- Web console: overview with health check and TTL, investors, rules, transfer
  checker, operations (send, mint, burn, freeze, partial freeze, forced
  transfer, recovery, pause), audit log, deployment wizard, docs page.
- Demo token on testnet, recorded in `deployments/testnet.json`.
- CI for Rust, contracts, TypeScript and end-to-end tests on a local network;
  scheduled workflows for live testnet tests and demo token upkeep.
