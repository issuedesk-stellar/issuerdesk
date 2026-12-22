import { isContractId, isWalletAddress } from "../address.js";
import { fromHex, randomBytes, toHex } from "../bytes.js";
import type { ModuleKind } from "../kinds.js";

/**
 * Rule settings chosen in the wizard. Amounts are decimal strings of base
 * units so the config survives JSON storage without losing precision.
 */
export type ModuleConfig =
  | { kind: "country_allow"; countries: number[] }
  | { kind: "country_restrict"; countries: number[] }
  | { kind: "transfer_allow"; users: string[] }
  | { kind: "initial_lockup_period"; ledgers: number }
  | { kind: "max_balance"; max: string }
  | { kind: "supply_limit"; limit: string }
  | { kind: "time_transfers_limits"; limits: { duration: number; value: string }[] };

export type IssuerConfig =
  /** Deploy a claim issuer owned by the deployer, and allow this Ed25519 public key (hex) to sign. */
  | { mode: "deploy"; signingPublicKey: string }
  /** Trust a claim issuer contract that already exists. */
  | { mode: "existing"; address: string };

export interface DeployConfig {
  version: 1;
  /** Random id that, with the deployer, fixes every contract address. */
  deploymentId: string;
  network: "testnet" | "local";
  /** Admin of every contract; signs every transaction. */
  deployer: string;
  /** Holder of the `manager` role (operator). Usually the deployer. */
  manager: string;
  token: { name: string; symbol: string };
  /** Required proof topics, e.g. [1] for KYC. */
  topics: number[];
  issuer: IssuerConfig;
  modules: ModuleConfig[];
}

export function newDeploymentId(): string {
  return toHex(randomBytes(16));
}

/** Returns every problem with a config, in plain words. Empty when valid. */
export function validateConfig(config: DeployConfig): string[] {
  const errors: string[] = [];
  if (config.version !== 1) errors.push("Unsupported config version.");
  if (!/^[0-9a-f]{32}$/.test(config.deploymentId)) errors.push("Deployment id must be 32 hex characters.");
  if (!isWalletAddress(config.deployer)) errors.push("Deployer is not a valid address.");
  if (!isWalletAddress(config.manager)) errors.push("Manager is not a valid address.");
  else if (config.manager !== config.deployer) {
    errors.push(
      "The deployer must also hold the manager role during setup, because one wallet signs every setup transaction. Grant the role to other operators after deployment.",
    );
  }
  const name = config.token.name.trim();
  if (name.length < 1 || name.length > 64) errors.push("Token name must be 1 to 64 characters.");
  if (!/^[A-Za-z0-9]{1,12}$/.test(config.token.symbol)) errors.push("Symbol must be 1 to 12 letters or digits.");
  if (config.topics.length === 0) errors.push("Choose at least one required proof topic.");
  if (new Set(config.topics).size !== config.topics.length) errors.push("Proof topics must be unique.");
  for (const t of config.topics) {
    if (!Number.isInteger(t) || t < 0 || t > 0xffffffff) errors.push(`Topic ${t} is not a u32.`);
  }
  if (config.issuer.mode === "deploy") {
    try {
      if (fromHex(config.issuer.signingPublicKey).length !== 32) throw new Error();
    } catch {
      errors.push("Issuer signing key must be a 32-byte Ed25519 public key in hex.");
    }
  } else if (!isContractId(config.issuer.address)) {
    errors.push("Existing claim issuer must be a contract address (C...).");
  }
  const kinds = new Set<ModuleKind>();
  for (const m of config.modules) {
    if (kinds.has(m.kind)) errors.push(`Rule ${m.kind} is listed twice.`);
    kinds.add(m.kind);
    errors.push(...validateModule(m));
  }
  return errors;
}

function isCountry(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= 999;
}

function isAmount(s: string): boolean {
  return /^\d+$/.test(s) && BigInt(s) >= 0n && BigInt(s) < 1n << 127n;
}

export function validateModule(m: ModuleConfig): string[] {
  switch (m.kind) {
    case "country_allow":
    case "country_restrict":
      if (m.countries.length === 0) {
        return [m.kind === "country_allow" ? "Allow at least one country." : "Restrict at least one country."];
      }
      return m.countries.filter((c) => !isCountry(c)).map((c) => `${c} is not an ISO 3166-1 numeric country code.`);
    case "transfer_allow":
      return m.users.filter((u) => !isWalletAddress(u)).map((u) => `${u} is not a valid wallet address.`);
    case "initial_lockup_period":
      return Number.isInteger(m.ledgers) && m.ledgers >= 0 && m.ledgers <= 0xffffffff
        ? []
        : ["Lock-up period must be a whole number of ledgers."];
    case "max_balance":
      return isAmount(m.max) && BigInt(m.max) > 0n ? [] : ["Maximum balance must be a positive amount."];
    case "supply_limit":
      return isAmount(m.limit) && BigInt(m.limit) > 0n ? [] : ["Supply limit must be a positive amount."];
    case "time_transfers_limits": {
      const errs: string[] = [];
      if (m.limits.length === 0) errs.push("Add at least one time window.");
      if (m.limits.length > 8) errs.push("At most 8 time windows are allowed.");
      if (new Set(m.limits.map((l) => l.duration)).size !== m.limits.length) errs.push("Window lengths must be unique.");
      for (const l of m.limits) {
        if (!Number.isInteger(l.duration) || l.duration <= 0) errs.push("Window length must be a positive number of ledgers.");
        if (!isAmount(l.value) || BigInt(l.value) <= 0n) errs.push("Window limit must be a positive amount.");
      }
      return errs;
    }
  }
}
