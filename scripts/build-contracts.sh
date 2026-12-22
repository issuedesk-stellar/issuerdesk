#!/usr/bin/env bash
# Builds every contract with the Stellar CLI and records each WASM hash.
#
#   scripts/build-contracts.sh          build, copy WASM into packages/sdk/wasm, record hashes
#   scripts/build-contracts.sh --check  build and fail if the committed WASM or hashes differ
#
# Hashes are written to deployments/wasm-hashes.json and
# packages/sdk/src/wasm-hashes.ts. The SDK uploads these exact files when it
# deploys, so the hashes in the app always match the bytes it sends.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v stellar >/dev/null 2>&1; then
  echo "error: the Stellar CLI is not installed. Install 30.1.0: cargo install --locked stellar-cli --version 30.1.0" >&2
  exit 1
fi

echo "Stellar CLI: $(stellar --version | head -n 1)"
stellar contract build
node scripts/record-wasm-hashes.mjs "$@"
