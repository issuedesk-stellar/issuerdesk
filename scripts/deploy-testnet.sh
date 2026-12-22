#!/usr/bin/env bash
# Uploads the contract code and sets up the IssuerDesk demo token on Stellar
# testnet (unaudited): full stack with all seven rule modules, three made-up
# demo investors, and the main flow (mint, refused transfer, fix, transfer,
# partial freeze, freeze, recovery). Writes deployments/<network>.json.
#
# Safe to run again: every step is checked on-chain first and skipped when done.
# After a testnet reset, pass --fresh to start a new deployment.
#
# Usage: scripts/deploy-testnet.sh [--fresh] [--network testnet|local]
# Keys are generated on first use in .issuerdesk/<network>/keys.json (git-ignored).
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

scripts/build-contracts.sh --check
pnpm --filter @issuerdesk/sdk --filter @issuerdesk/cli build

network="testnet"
args=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --network) network="$2"; shift 2 ;;
    --fresh) args+=("--fresh"); shift ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

ISSUERDESK_ROOT="$root" node packages/cli/dist/index.js demo-setup --network "$network" "${args[@]}"
