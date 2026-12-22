import { readFileSync } from "node:fs";

import { Keypair } from "@stellar/stellar-sdk";

import type { DeployConfig } from "../src/deploy/config.js";
import type { WasmSource } from "../src/deploy/steps.js";
import { toHex } from "../src/bytes.js";
import { issuerKeyFromSeed } from "../src/claims.js";
import { keypairSigner } from "../src/signer.js";
import { WASM } from "../src/wasm-hashes.js";

export const nodeWasm: WasmSource = async (kind) =>
  new Uint8Array(readFileSync(new URL(`../wasm/${WASM[kind].file}`, import.meta.url)));

export const deployer = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(7));
export const signer = keypairSigner(deployer);
export const issuerKey = issuerKeyFromSeed(new Uint8Array(32).fill(9));

export function sampleConfig(overrides: Partial<DeployConfig> = {}): DeployConfig {
  return {
    version: 1,
    deploymentId: "0123456789abcdef0123456789abcdef",
    network: "local",
    deployer: deployer.publicKey(),
    manager: deployer.publicKey(),
    token: { name: "Demo Property Fund", symbol: "DPF" },
    topics: [1, 2],
    issuer: { mode: "deploy", signingPublicKey: toHex(issuerKey.publicKey) },
    modules: [
      { kind: "country_allow", countries: [840, 276] },
      { kind: "country_restrict", countries: [408] },
      { kind: "transfer_allow", users: [deployer.publicKey()] },
      { kind: "initial_lockup_period", ledgers: 17280 },
      { kind: "max_balance", max: "5000000000" },
      { kind: "supply_limit", limit: "10000000000000" },
      { kind: "time_transfers_limits", limits: [{ duration: 17280, value: "1000000000" }] },
    ],
    ...overrides,
  };
}
