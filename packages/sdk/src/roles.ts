import type { ChainClient } from "./chain.js";
import { MANAGER_ROLE } from "./kinds.js";
import { native, sc } from "./scval.js";

/**
 * Who may do what, as enforced by the example contracts at v0.8.0:
 * - functions marked `only_role(operator, "manager")` need the manager role
 *   on that contract, and the operator's signature;
 * - `only_admin` functions (pause, unpause, module binding) need the admin;
 * - the claim issuer and identity contracts are `Ownable`.
 */
export type Requirement =
  | { kind: "manager"; contract: "token" | "compliance" | "claim_topics_and_issuers" | "identity_registry" | "module" }
  | { kind: "admin"; contract: "token" | "module" }
  | { kind: "owner"; contract: "claim_issuer" | "identity" }
  | { kind: "holder" };

export type Action =
  | "mint"
  | "burn"
  | "freeze"
  | "partial_freeze"
  | "forced_transfer"
  | "recover"
  | "pause"
  | "transfer"
  | "register_identity"
  | "recover_identity"
  | "add_claim"
  | "allow_issuer_key"
  | "manage_topics"
  | "configure_module"
  | "bind_module"
  | "register_module";

export const ACTION_REQUIREMENTS: Record<Action, Requirement> = {
  mint: { kind: "manager", contract: "token" },
  burn: { kind: "manager", contract: "token" },
  freeze: { kind: "manager", contract: "token" },
  partial_freeze: { kind: "manager", contract: "token" },
  forced_transfer: { kind: "manager", contract: "token" },
  recover: { kind: "manager", contract: "token" },
  pause: { kind: "admin", contract: "token" },
  transfer: { kind: "holder" },
  register_identity: { kind: "manager", contract: "identity_registry" },
  recover_identity: { kind: "manager", contract: "identity_registry" },
  add_claim: { kind: "owner", contract: "identity" },
  allow_issuer_key: { kind: "owner", contract: "claim_issuer" },
  manage_topics: { kind: "manager", contract: "claim_topics_and_issuers" },
  configure_module: { kind: "manager", contract: "module" },
  bind_module: { kind: "admin", contract: "module" },
  register_module: { kind: "manager", contract: "compliance" },
};

export function describeRequirement(req: Requirement): string {
  const names: Record<string, string> = {
    token: "token",
    compliance: "compliance contract",
    claim_topics_and_issuers: "claim topics contract",
    identity_registry: "identity registry",
    module: "rule module",
    claim_issuer: "claim issuer",
    identity: "identity contract",
  };
  switch (req.kind) {
    case "manager":
      return `Needs the manager role on the ${names[req.contract]}.`;
    case "admin":
      return `Needs the admin of the ${names[req.contract]}.`;
    case "owner":
      return `Needs the owner of the ${names[req.contract]}.`;
    case "holder":
      return "Needs the sending wallet's signature.";
  }
}

/**
 * Whether `account` holds the manager role. Some contracts (the identity
 * registry example) use the role without exporting `has_role`, so when the
 * call is not available the role is read from storage, where
 * stellar-access keeps it under `HasRole(account, role)`.
 */
export async function hasManagerRole(chain: ChainClient, contract: string, account: string): Promise<boolean> {
  const res = await chain.tryRead<number | null | undefined>(contract, "has_role", [sc.address(account), sc.symbol(MANAGER_ROLE)]);
  if (res.ok) return res.value !== null && res.value !== undefined;
  const key = sc.vec([sc.symbol("HasRole"), sc.address(account), sc.symbol(MANAGER_ROLE)]);
  return (await chain.readPersistentEntry(contract, key)) !== null;
}

/** The contract's admin: `get_admin`, or the `Admin` instance-storage entry when that call is not exported. */
export async function getAdmin(chain: ChainClient, contract: string): Promise<string | null> {
  const res = await chain.tryRead<string | null | undefined>(contract, "get_admin");
  if (res.ok) return res.value ?? null;
  const v = await chain.readInstanceEntry(contract, sc.vec([sc.symbol("Admin")]));
  return v ? native<string>(v) : null;
}

export async function getOwner(chain: ChainClient, contract: string): Promise<string | null> {
  const res = await chain.tryRead<string | null | undefined>(contract, "get_owner");
  return res.ok ? (res.value ?? null) : null;
}

/** The roles one account holds across a token's contracts. */
export interface RoleSet {
  account: string;
  tokenAdmin: boolean;
  tokenManager: boolean;
  complianceManager: boolean;
  topicsManager: boolean;
  registryManager: boolean;
  /** Claim issuers (by address) this account owns. */
  issuerOwner: Record<string, boolean>;
}

export async function readRoles(
  chain: ChainClient,
  contracts: { token: string; compliance: string; claimTopicsAndIssuers: string; identityRegistry: string; claimIssuers: string[] },
  account: string,
): Promise<RoleSet> {
  const [tokenAdmin, tokenManager, complianceManager, topicsManager, registryManager, owners] = await Promise.all([
    getAdmin(chain, contracts.token).then((a) => a === account),
    hasManagerRole(chain, contracts.token, account),
    hasManagerRole(chain, contracts.compliance, account),
    hasManagerRole(chain, contracts.claimTopicsAndIssuers, account),
    hasManagerRole(chain, contracts.identityRegistry, account),
    Promise.all(contracts.claimIssuers.map((i) => getOwner(chain, i))),
  ]);
  const issuerOwner: Record<string, boolean> = {};
  contracts.claimIssuers.forEach((issuer, i) => {
    issuerOwner[issuer] = owners[i] === account;
  });
  return { account, tokenAdmin, tokenManager, complianceManager, topicsManager, registryManager, issuerOwner };
}

/** Whether `roles` satisfies an action whose target is one of the token's core contracts. */
export function canPerform(roles: RoleSet, action: Action): boolean {
  const req = ACTION_REQUIREMENTS[action];
  switch (req.kind) {
    case "holder":
      return true;
    case "admin":
      return req.contract === "token" ? roles.tokenAdmin : false;
    case "manager":
      switch (req.contract) {
        case "token":
          return roles.tokenManager;
        case "compliance":
          return roles.complianceManager;
        case "claim_topics_and_issuers":
          return roles.topicsManager;
        case "identity_registry":
          return roles.registryManager;
        case "module":
          return false;
      }
      return false;
    case "owner":
      return false;
  }
}
