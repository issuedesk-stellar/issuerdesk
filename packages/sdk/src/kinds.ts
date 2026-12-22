import type { ComplianceHook } from "./scval.js";

export type ModuleKind =
  | "country_allow"
  | "country_restrict"
  | "initial_lockup_period"
  | "max_balance"
  | "supply_limit"
  | "time_transfers_limits"
  | "transfer_allow";

export type CoreKind =
  | "claim_topics_and_issuers"
  | "claim_issuer"
  | "identity"
  | "identity_registry"
  | "identity_verifier"
  | "compliance"
  | "token";

export type ContractKind = CoreKind | ModuleKind;

export const CORE_LABELS: Record<CoreKind, { label: string; purpose: string }> = {
  claim_topics_and_issuers: {
    label: "Claim topics and issuers",
    purpose: "Which proofs are required, and who is trusted to give them.",
  },
  claim_issuer: { label: "Claim issuer", purpose: "Checks signed proofs." },
  identity: { label: "Identity", purpose: "Stores one investor's proofs." },
  identity_registry: {
    label: "Identity registry",
    purpose: "Links wallets to identities and countries.",
  },
  identity_verifier: {
    label: "Identity verifier",
    purpose: "Combines the registry and the proof rules into a yes or no.",
  },
  compliance: {
    label: "Compliance",
    purpose: "Runs the rule modules on each transfer, mint and burn.",
  },
  token: { label: "Token", purpose: "The regulated token." },
};

export interface ModuleInfo {
  kind: ModuleKind;
  /** The string the module's `name()` function returns. */
  contractName: string;
  label: string;
  /** One plain sentence for the rules page. */
  description: string;
  /** Hooks the module acts on, in the order the upstream guide lists them. */
  hooks: ComplianceHook[];
  /** True when the module looks up identities or countries in the registry. */
  needsIdentityRegistry: boolean;
  /** True when the module keeps per-token books and refuses hooks (error 398) until its compliance address is set. */
  needsComplianceAddress: boolean;
  /** What an empty configuration does, so users are warned before registering. */
  emptyBehaviour: string;
}

export const MODULES: Record<ModuleKind, ModuleInfo> = {
  country_allow: {
    kind: "country_allow",
    contractName: "CountryAllowModule",
    label: "Country allow list",
    description: "Only recipients with at least one country on the list may receive tokens.",
    hooks: ["Transferred", "Created"],
    needsIdentityRegistry: true,
    needsComplianceAddress: false,
    emptyBehaviour: "An empty list refuses every mint and transfer.",
  },
  country_restrict: {
    kind: "country_restrict",
    contractName: "CountryRestrictModule",
    label: "Country restrictions",
    description: "Recipients with any listed country may not receive tokens.",
    hooks: ["Transferred", "Created"],
    needsIdentityRegistry: true,
    needsComplianceAddress: false,
    emptyBehaviour: "An empty list blocks no one.",
  },
  initial_lockup_period: {
    kind: "initial_lockup_period",
    contractName: "InitialLockupPeriodModule",
    label: "Lock-up period",
    description: "Newly minted tokens cannot be transferred until a number of ledgers has passed.",
    hooks: ["Transferred", "Created", "Destroyed"],
    needsIdentityRegistry: false,
    needsComplianceAddress: true,
    emptyBehaviour: "A period of 0 creates no locks.",
  },
  max_balance: {
    kind: "max_balance",
    contractName: "MaxBalanceModule",
    label: "Maximum balance",
    description: "Caps the total balance each identity may hold across all its wallets.",
    hooks: ["Transferred", "Created", "Destroyed"],
    needsIdentityRegistry: true,
    needsComplianceAddress: true,
    emptyBehaviour: "A maximum of 0 refuses every mint and transfer.",
  },
  supply_limit: {
    kind: "supply_limit",
    contractName: "SupplyLimitModule",
    label: "Supply limit",
    description: "Caps the total number of tokens that can exist.",
    hooks: ["Created", "Destroyed"],
    needsIdentityRegistry: false,
    needsComplianceAddress: true,
    emptyBehaviour: "A limit of 0 refuses every mint.",
  },
  time_transfers_limits: {
    kind: "time_transfers_limits",
    contractName: "TimeTransfersLimitsModule",
    label: "Time-based transfer limit",
    description: "Caps how much each identity may send within a rolling window of ledgers.",
    hooks: ["Transferred"],
    needsIdentityRegistry: true,
    needsComplianceAddress: true,
    emptyBehaviour: "No windows means no limit.",
  },
  transfer_allow: {
    kind: "transfer_allow",
    contractName: "TransferAllowModule",
    label: "Transfer allowlist",
    description: "A transfer passes only when the sender or the recipient is on the allowlist.",
    hooks: ["Transferred"],
    needsIdentityRegistry: false,
    needsComplianceAddress: false,
    emptyBehaviour: "An empty allowlist refuses every regular transfer.",
  },
};

export const MODULE_KINDS = Object.keys(MODULES) as ModuleKind[];

export function moduleKindFromName(name: string): ModuleKind | null {
  return MODULE_KINDS.find((k) => MODULES[k].contractName === name) ?? null;
}

export const HOOK_LABELS: Record<ComplianceHook, string> = {
  Transferred: "transfers",
  Created: "mints",
  Destroyed: "burns",
};

/** Upper bounds enforced by the contracts. */
export const LIMITS = {
  maxLocksPerWallet: 512,
  maxTimeWindows: 8,
};

/** The role name the example contracts use for operators. */
export const MANAGER_ROLE = "manager";
/** Signature scheme of the example claim issuer (Ed25519). */
export const SCHEME_ED25519 = 101;
