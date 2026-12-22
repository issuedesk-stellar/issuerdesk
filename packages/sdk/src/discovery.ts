import type { ChainClient } from "./chain.js";
import { mapLimit } from "./chain.js";
import { moduleRegistryKey } from "./deploy/steps.js";
import { HOOK_LABELS, MODULES, moduleKindFromName, type CoreKind, type ModuleKind } from "./kinds.js";
import { LEDGERS_PER_DAY } from "./network.js";
import { COMPLIANCE_HOOKS, native, sc, type ComplianceHook } from "./scval.js";
import { WASM } from "./wasm-hashes.js";

/**
 * Discovery starts from a token address and follows the links the contracts
 * expose (token → compliance and verifier → registry and claim topics →
 * issuers; compliance → modules per hook). The health check then reports
 * every link that is missing or does not point back, in plain words.
 */

export type Severity = "error" | "warning" | "info";

export interface Finding {
  severity: Severity;
  /** Stable identifier, e.g. `compliance-unbound`, for tests and docs. */
  code: string;
  /** Contract the finding is about. */
  contract: string;
  title: string;
  detail: string;
  /** What to do about it, when there is something to do. */
  fix?: string;
}

export interface ContractHealth {
  address: string;
  kind: CoreKind | ModuleKind | "claim_issuer" | "unknown";
  exists: boolean;
  /** Last ledger the contract instance is live; null when unknown. */
  liveUntilLedger: number | null;
  /** True when the code hash matches the IssuerDesk build of this contract kind; null when the kind is unknown. */
  codeVerified: boolean | null;
  wasmHash: string | null;
}

export interface DiscoveredModule {
  address: string;
  /** What `name()` returned, or null when the call failed. */
  name: string | null;
  /** Null for modules IssuerDesk does not know: the checker reports these as unknown. */
  kind: ModuleKind | null;
  hooks: ComplianceHook[];
  /** Hooks the module needs that it is not registered on. */
  missingHooks: ComplianceHook[];
  /** Compliance address the module has for this token; null when unset. */
  complianceAddress: string | null;
  /** Identity registry the module has for this token; null when unset or not applicable. */
  identityRegistry: string | null;
}

export interface TokenDiscovery {
  token: {
    address: string;
    name: string;
    symbol: string;
    decimals: number;
    totalSupply: bigint;
    paused: boolean;
    admin: string | null;
  } | null;
  compliance: string | null;
  identityVerifier: string | null;
  identityRegistry: string | null;
  claimTopicsAndIssuers: string | null;
  /** Required proof topics and the issuers trusted for each. */
  topics: { topic: number; issuers: string[] }[];
  issuers: string[];
  modules: DiscoveredModule[];
  contracts: ContractHealth[];
  findings: Finding[];
  latestLedger: number;
}

/** A contract that expires within this many ledgers is reported. Testnet gives new contracts about 7 days. */
export const TTL_WARNING_LEDGERS = 3 * LEDGERS_PER_DAY;

export async function discoverToken(chain: ChainClient, token: string): Promise<TokenDiscovery> {
  const findings: Finding[] = [];
  const add = (f: Finding) => findings.push(f);
  const latestLedger = await chain.latestLedger();
  const result: TokenDiscovery = {
    token: null,
    compliance: null,
    identityVerifier: null,
    identityRegistry: null,
    claimTopicsAndIssuers: null,
    topics: [],
    issuers: [],
    modules: [],
    contracts: [],
    findings,
    latestLedger,
  };

  if (!(await chain.contractExists(token))) {
    add({
      severity: "error",
      code: "token-missing",
      contract: token,
      title: "No contract at this address",
      detail: "The network has no contract with this address. It may be mistyped, on another network, or removed by a testnet reset.",
      fix: "Check the address and that the app is on testnet.",
    });
    return result;
  }

  const name = await chain.tryRead<string>(token, "name");
  const compliance = await chain.tryRead<string>(token, "compliance");
  const verifier = await chain.tryRead<string>(token, "identity_verifier");
    // A missing function fails without a contract error code; an unset link panics with one.
  if (!name.ok || (!compliance.ok && compliance.code === null && !verifier.ok && verifier.code === null)) {
    add({
      severity: "error",
      code: "not-rwa-token",
      contract: token,
      title: "This is not a SEP-57 regulated token",
      detail: "The contract does not answer the token functions IssuerDesk reads (name, compliance, identity_verifier).",
    });
    return result;
  }
  const [symbol, decimals, totalSupply, paused, admin] = await Promise.all([
    chain.read<string>(token, "symbol"),
    chain.read<number>(token, "decimals"),
    chain.read<bigint>(token, "total_supply"),
    chain.tryRead<boolean>(token, "paused"),
    chain.tryRead<string | null>(token, "get_admin"),
  ]);
  result.token = {
    address: token,
    name: name.value,
    symbol,
    decimals,
    totalSupply: BigInt(totalSupply),
    paused: paused.ok ? paused.value : false,
    admin: admin.ok ? admin.value : null,
  };
  if (result.token.paused) {
    add({
      severity: "warning",
      code: "token-paused",
      contract: token,
      title: "The token is paused",
      detail: "Every transfer, mint and burn is refused (error 1000) until the admin unpauses it.",
      fix: "Unpause the token on the operations page (admin key).",
    });
  }

  // Compliance
  if (!compliance.ok) {
    add({
      severity: "error",
      code: "compliance-not-set",
      contract: token,
      title: "The token has no compliance contract",
      detail: "Transfers cannot be checked against rules, so they fail.",
      fix: "Set a compliance contract with set_compliance (manager role).",
    });
  } else {
    result.compliance = compliance.value;
  }

  // Verifier → registry and claim topics
  if (!verifier.ok) {
    add({
      severity: "error",
      code: "verifier-not-set",
      contract: token,
      title: "The token has no identity verifier",
      detail: "Identities cannot be checked, so every transfer and mint fails.",
      fix: "Set an identity verifier with set_identity_verifier (manager role).",
    });
  } else {
    result.identityVerifier = verifier.value;
    const irs = await chain.tryRead<string>(verifier.value, "identity_registry_storage");
    const cti = await chain.tryRead<string>(verifier.value, "claim_topics_and_issuers");
    if (irs.ok) result.identityRegistry = irs.value;
    else
      add({
        severity: "error",
        code: "registry-not-set",
        contract: verifier.value,
        title: "The identity verifier has no identity registry",
        detail: "Wallets cannot be looked up, so every identity check fails.",
        fix: "Set the identity registry on the verifier (manager role).",
      });
    if (cti.ok) result.claimTopicsAndIssuers = cti.value;
    else
      add({
        severity: "error",
        code: "topics-not-set",
        contract: verifier.value,
        title: "The identity verifier has no claim topics contract",
        detail: "Required proofs cannot be looked up, so every identity check fails.",
        fix: "Set the claim topics and issuers contract on the verifier (manager role).",
      });
  }

  // Bindings back to the token.
  for (const [address, code, label] of [
    [result.compliance, "compliance-unbound", "compliance contract"],
    [result.identityRegistry, "registry-unbound", "identity registry"],
  ] as const) {
    if (!address) continue;
    const linked = await chain.tryRead<string[]>(address, "linked_tokens");
    if (!linked.ok) {
      add({
        severity: "error",
        code: `${code.split("-")[0]}-unreadable`,
        contract: address,
        title: `The ${label} cannot be read`,
        detail: `Reading linked_tokens failed: ${linked.message}`,
      });
    } else if (!linked.value.includes(token)) {
      add({
        severity: "error",
        code,
        contract: address,
        title: `The token is not bound to the ${label}`,
        detail:
          code === "compliance-unbound"
            ? "The compliance contract refuses hook calls from tokens that are not bound to it, so every transfer fails."
            : "The identity registry only serves tokens bound to it; recovery and module lookups fail.",
        fix: `Call bind_token on the ${label} with the token address (manager role).`,
      });
    }
  }

  // Claim topics and trusted issuers.
  if (result.claimTopicsAndIssuers) {
    const map = await chain.tryRead<Map<number, string[]>>(result.claimTopicsAndIssuers, "get_claim_topics_and_issuers");
    if (map.ok) {
      const entries = map.value instanceof Map ? [...map.value.entries()] : Object.entries(map.value).map(([k, v]) => [Number(k), v] as const);
      result.topics = entries.map(([topic, issuers]) => ({ topic: Number(topic), issuers: [...(issuers as string[])] }));
      result.issuers = [...new Set(result.topics.flatMap((t) => t.issuers))];
      if (result.topics.length === 0) {
        add({
          severity: "warning",
          code: "no-topics",
          contract: result.claimTopicsAndIssuers,
          title: "No proofs are required",
          detail: "Any wallet registered in the identity registry passes the identity check, with no signed proof.",
          fix: "Add a required topic (for example 1 for KYC) and trust a claim issuer for it.",
        });
      }
      for (const t of result.topics) {
        if (t.issuers.length === 0) {
          add({
            severity: "warning",
            code: "topic-without-issuer",
            contract: result.claimTopicsAndIssuers,
            title: `Topic ${t.topic} has no trusted issuer`,
            detail: "The contract skips a topic with no trusted issuer, so this proof is not actually required.",
            fix: `Trust a claim issuer for topic ${t.topic}.`,
          });
        }
      }
    }
  }

  // Modules per hook, in registration order.
  if (result.compliance) {
    const byModule = new Map<string, ComplianceHook[]>();
    for (const hook of COMPLIANCE_HOOKS) {
      const mods = await chain.tryRead<string[]>(result.compliance, "get_modules_for_hook", [sc.unitEnum(hook)]);
      if (!mods.ok) continue;
      for (const m of mods.value) byModule.set(m, [...(byModule.get(m) ?? []), hook]);
    }
    result.modules = await mapLimit([...byModule.entries()], 4, async ([address, hooks]) =>
      inspectModule(chain, address, hooks, token),
    );
    for (const m of result.modules) moduleFindings(m, result, add);
  }

  // Contract health: existence, TTL and code verification.
  const core: [string | null, ContractHealth["kind"]][] = [
    [token, "token"],
    [result.compliance, "compliance"],
    [result.identityVerifier, "identity_verifier"],
    [result.identityRegistry, "identity_registry"],
    [result.claimTopicsAndIssuers, "claim_topics_and_issuers"],
    ...result.issuers.map((i) => [i, "claim_issuer"] as [string, ContractHealth["kind"]]),
    ...result.modules.map((m) => [m.address, m.kind ?? "unknown"] as [string, ContractHealth["kind"]]),
  ];
  result.contracts = await mapLimit(
    core.filter((c): c is [string, ContractHealth["kind"]] => c[0] !== null),
    4,
    async ([address, kind]) => contractHealth(chain, address, kind),
  );
  for (const c of result.contracts) healthFindings(c, latestLedger, add);

  return result;
}

async function inspectModule(
  chain: ChainClient,
  address: string,
  hooks: ComplianceHook[],
  token: string,
): Promise<DiscoveredModule> {
  const name = await chain.tryRead<string>(address, "name");
  const kind = name.ok ? moduleKindFromName(name.value) : null;
  const ca = await chain.tryRead<string>(address, "get_compliance_address", [sc.address(token)]);
  let identityRegistry: string | null = null;
  if (kind && MODULES[kind].needsIdentityRegistry) {
    const v = await chain.readPersistentEntry(address, moduleRegistryKey(token));
    identityRegistry = v ? native<string>(v) : null;
  }
  return {
    address,
    name: name.ok ? name.value : null,
    kind,
    hooks,
    missingHooks: kind ? MODULES[kind].hooks.filter((h) => !hooks.includes(h)) : [],
    complianceAddress: ca.ok ? ca.value : null,
    identityRegistry,
  };
}

function moduleFindings(m: DiscoveredModule, d: TokenDiscovery, add: (f: Finding) => void): void {
  if (!m.kind) {
    add({
      severity: "warning",
      code: "module-unknown",
      contract: m.address,
      title: `Unknown rule module${m.name ? ` "${m.name}"` : ""}`,
      detail:
        "IssuerDesk does not know this module. The transfer checker reports it as unknown, never as passed; the network simulation still gives the final answer.",
    });
    return;
  }
  const info = MODULES[m.kind];
  if (info.needsComplianceAddress && m.complianceAddress !== d.compliance) {
    add({
      severity: "error",
      code: m.complianceAddress ? "module-wrong-compliance" : "module-unbound",
      contract: m.address,
      title: `${info.label} is not bound to this token's compliance contract`,
      detail: m.complianceAddress
        ? `It points at ${m.complianceAddress} instead, so its hooks refuse calls (error 398 or an auth failure).`
        : "Its hooks fail with ComplianceNotSet (398), so every operation it is registered for fails.",
      fix: "Call set_compliance_address on the module with the token and compliance addresses (module admin).",
    });
  }
  if (info.needsIdentityRegistry && m.identityRegistry !== d.identityRegistry) {
    add({
      severity: "error",
      code: m.identityRegistry ? "module-wrong-registry" : "module-registry-not-set",
      contract: m.address,
      title: `${info.label} has ${m.identityRegistry ? "the wrong" : "no"} identity registry`,
      detail: m.identityRegistry
        ? `It reads identities from ${m.identityRegistry}, not from the token's registry, so its decisions use other data.`
        : "It cannot look up identities or countries and fails with IdentityRegistryNotSet (396).",
      fix: "Call set_identity_registry_storage on the module with the token and registry addresses (manager role).",
    });
  }
  if (m.missingHooks.length) {
    add({
      severity: info.needsComplianceAddress ? "error" : "warning",
      code: "module-missing-hooks",
      contract: m.address,
      title: `${info.label} is not registered for ${m.missingHooks.map((h) => HOOK_LABELS[h]).join(" and ")}`,
      detail: info.needsComplianceAddress
        ? "This module keeps running totals; without every hook its books drift from real balances."
        : "The rule does not apply to those operations.",
      fix: `Register the module on the ${m.missingHooks.join(", ")} hook${m.missingHooks.length > 1 ? "s" : ""} (manager role on compliance).`,
    });
  }
}

async function contractHealth(chain: ChainClient, address: string, kind: ContractHealth["kind"]): Promise<ContractHealth> {
  const ttl = await chain.contractInstanceTtl(address);
  const wasmHash = ttl.exists ? await chain.contractWasmHash(address) : null;
  const expected = kind === "unknown" ? null : WASM[kind].sha256;
  return {
    address,
    kind,
    exists: ttl.exists,
    liveUntilLedger: ttl.liveUntilLedger,
    codeVerified: expected === null || wasmHash === null ? null : wasmHash === expected,
    wasmHash,
  };
}

function healthFindings(c: ContractHealth, latest: number, add: (f: Finding) => void): void {
  if (!c.exists) {
    add({
      severity: "error",
      code: "contract-missing",
      contract: c.address,
      title: "Linked contract not found",
      detail: "A contract this token links to does not exist on the network.",
    });
    return;
  }
  if (c.liveUntilLedger !== null && c.liveUntilLedger < latest) {
    add({
      severity: "error",
      code: "contract-archived",
      contract: c.address,
      title: "Contract storage is archived",
      detail: "Its instance passed its time to live. Calls fail until it is restored.",
      fix: "Restore the contract (IssuerDesk adds the restore step automatically when it submits).",
    });
  } else if (c.liveUntilLedger !== null && c.liveUntilLedger - latest < TTL_WARNING_LEDGERS) {
    const days = Math.max(0, Math.floor((c.liveUntilLedger - latest) / LEDGERS_PER_DAY));
    add({
      severity: "warning",
      code: "contract-expiring",
      contract: c.address,
      title: `Contract storage expires in about ${days} day${days === 1 ? "" : "s"}`,
      detail: "After that it is archived and calls fail until it is restored.",
      fix: "Extend its time to live from the overview page.",
    });
  }
  if (c.codeVerified === false) {
    add({
      severity: "info",
      code: "code-unverified",
      contract: c.address,
      title: "Code differs from the IssuerDesk build",
      detail: `This contract runs code with hash ${c.wasmHash?.slice(0, 12)}…, not the OpenZeppelin v0.8.0 example IssuerDesk ships. Explanations assume the example's behaviour.`,
    });
  }
}

export function hasErrors(d: TokenDiscovery): boolean {
  return d.findings.some((f) => f.severity === "error");
}
