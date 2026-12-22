# Contributing

Thanks for helping. IssuerDesk is a testnet-only tool; contributions that
make it clearer, safer or more complete are welcome. Good first tasks are in
the issues labelled `good first issue`, and each one says which files to
touch and how to test the change.

## Setup

You need Node 22.12 or later (see `.nvmrc`) and pnpm 10. For contract work,
also Rust (the version in `rust-toolchain.toml` is installed automatically by
rustup) and Stellar CLI 30.1.0.

```bash
pnpm install
```

```bash
pnpm dev
```

`pnpm dev` builds the SDK and CLI, then starts the web app on
http://localhost:3000 against testnet. The demo token works without a wallet.

## Checks

Run these before opening a pull request. CI runs the same.

```bash
pnpm build:packages
```

```bash
pnpm lint
```

```bash
pnpm typecheck
```

```bash
pnpm test
```

For Rust changes:

```bash
cargo fmt --all --check
```

```bash
cargo clippy --all-targets -- -D warnings
```

```bash
cargo test --workspace
```

## End-to-end tests

They run against a local Stellar network in Docker:

```bash
docker run -d --name stellar-local -p 8000:8000 stellar/quickstart --local --enable rpc,horizon,friendbot
```

```bash
node packages/cli/dist/index.js demo-setup --network local
```

```bash
NEXT_PUBLIC_ISSUERDESK_NETWORK=local pnpm --filter @issuerdesk/web run build
```

```bash
pnpm --filter @issuerdesk/web exec playwright install chromium
```

```bash
pnpm test:e2e
```

CI pins the quickstart image by digest; see `.github/scripts/start-quickstart.sh`.

## Contracts

The files under `contracts/` (except `integration-tests/`) are copied from
OpenZeppelin stellar-contracts v0.8.0 and must stay identical to upstream.
See `contracts/NOTICE.md`. If you rebuild them, run
`scripts/build-contracts.sh` and commit the WASM and hash files it updates;
CI fails if they differ from a fresh build.

The transfer-checker fixtures are generated from the real contracts. After
changing `contracts/integration-tests`, regenerate them:

```bash
UPDATE_FIXTURES=1 cargo test -p issuerdesk-integration-tests
```

## Rules for changes

- Documentation describes what works today. Ideas go in issues.
- Never commit secrets, keys or personal data. `.env` is git-ignored; add new
  settings to `.env.example`.
- Never invent addresses, hashes or results in docs or tests. Addresses in the
  README come from `deployments/testnet.json`.
- One contract call per transaction.
- Amounts are integers (`bigint` in TypeScript, `i128` in contracts).
- Record a decision that others would ask about in `docs/DECISIONS.md`.
- Small commits that each build, with messages that say what changed and why.
