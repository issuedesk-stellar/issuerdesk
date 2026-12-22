import { Address, Operation, type xdr } from "@stellar/stellar-sdk";

import { complianceCalls, moduleCalls, toOperation, type Call } from "../calls.js";
import type { ChainClient } from "../chain.js";
import { fromHex } from "../bytes.js";
import { HOOK_LABELS, MODULES, type ContractKind } from "../kinds.js";
import { formatAmount } from "../amounts.js";
import { native, sc } from "../scval.js";
import { WASM } from "../wasm-hashes.js";
import type { ModuleConfig } from "./config.js";

/** Loads the WASM bytes for a contract kind (from disk in Node, by fetch in the browser). */
export type WasmSource = (kind: ContractKind) => Promise<Uint8Array>;

/**
 * One transaction in a plan. `isDone` reads the chain, so a plan can be
 * resumed from any point: finished steps are recognised and skipped.
 */
export interface PlannedStep {
  key: string;
  title: string;
  /** What the transaction does, in plain words, shown before signing. */
  detail: string;
  kind: "upload" | "deploy" | "invoke";
  /** The contract the step creates or calls, or the WASM hash it uploads. */
  target: string;
  isDone(chain: ChainClient): Promise<boolean>;
  operation(wasm: WasmSource): Promise<xdr.Operation>;
}

/** Runs a check and treats any read failure as "not done yet". */
export async function safely(check: () => Promise<boolean>): Promise<boolean> {
  try {
    return await check();
  } catch {
    return false;
  }
}

export function uploadStep(kind: ContractKind, label: string): PlannedStep {
  const { sha256, bytes } = WASM[kind];
  return {
    key: `upload:${kind}`,
    title: `Upload the ${label} code`,
    detail: `Stores the ${label} WASM (${Math.ceil(bytes / 1024)} KB, hash ${sha256.slice(0, 12)}…) on the network. Skipped if anyone has uploaded it before.`,
    kind: "upload",
    target: sha256,
    isDone: (chain) => safely(() => chain.codeExists(sha256)),
    operation: async (wasm) => Operation.uploadContractWasm({ wasm: await wasm(kind) }),
  };
}

export function deployStep(args: {
  key: string;
  kind: ContractKind;
  title: string;
  detail: string;
  deployer: string;
  address: string;
  salt: Uint8Array;
  constructorArgs: xdr.ScVal[];
}): PlannedStep {
  return {
    key: args.key,
    title: args.title,
    detail: args.detail,
    kind: "deploy",
    target: args.address,
    isDone: (chain) => safely(() => chain.contractExists(args.address)),
    operation: async () =>
      Operation.createCustomContract({
        address: Address.fromString(args.deployer),
        wasmHash: fromHex(WASM[args.kind].sha256),
        salt: args.salt,
        constructorArgs: args.constructorArgs,
      }),
  };
}

export function invokeStep(args: {
  key: string;
  title: string;
  detail: string;
  call: Call;
  isDone: (chain: ChainClient) => Promise<boolean>;
}): PlannedStep {
  return {
    key: args.key,
    title: args.title,
    detail: args.detail,
    kind: "invoke",
    target: args.call.contract,
    isDone: (chain) => safely(() => args.isDone(chain)),
    operation: async () => toOperation(args.call),
  };
}

/** Optional starting books for a module added to a token that already has holders. */
export interface ModulePreset {
  /** Aggregate balance per identity contract (for the maximum-balance module). */
  identityBalances?: { identity: string; balance: bigint }[];
  /** Current total supply (for the supply-limit module). */
  supply?: bigint;
}

function describeConfig(m: ModuleConfig, decimals: number): string {
  switch (m.kind) {
    case "country_allow":
      return `allow countries ${m.countries.join(", ")}`;
    case "country_restrict":
      return `restrict countries ${m.countries.join(", ")}`;
    case "transfer_allow":
      return m.users.length ? `allowlist ${m.users.length} wallet(s)` : "start with an empty allowlist";
    case "initial_lockup_period":
      return `lock new tokens for ${m.ledgers} ledgers`;
    case "max_balance":
      return `cap each identity at ${formatAmount(BigInt(m.max), decimals)} tokens`;
    case "supply_limit":
      return `cap total supply at ${formatAmount(BigInt(m.limit), decimals)} tokens`;
    case "time_transfers_limits":
      return m.limits
        .map((l) => `${formatAmount(BigInt(l.value), decimals)} tokens per ${l.duration} ledgers`)
        .join("; ");
  }
}

export function summarizeModule(m: ModuleConfig, decimals = 7): string {
  return `${MODULES[m.kind].label}: ${describeConfig(m, decimals)}.`;
}

/**
 * Steps that bind, configure and register one module for one token, in the
 * order the upstream guide requires: bind to compliance, set the identity
 * registry, load existing balances, set the policy, and only then register
 * the module on its hooks.
 */
export function moduleSetupSteps(args: {
  module: string;
  config: ModuleConfig;
  token: string;
  compliance: string;
  identityRegistry: string;
  operator: string;
  preset?: ModulePreset;
  decimals?: number;
}): PlannedStep[] {
  const { module, config, token, compliance, identityRegistry, operator } = args;
  const info = MODULES[config.kind];
  const k = `module:${config.kind}`;
  const steps: PlannedStep[] = [];
  const decimals = args.decimals ?? 7;

  steps.push(
    invokeStep({
      key: `${k}:bind`,
      title: `Bind the ${info.label} rule to the compliance contract`,
      detail: "Tells the rule which compliance contract may call it for this token.",
      call: moduleCalls.setComplianceAddress(module, token, compliance, operator),
      isDone: async (chain) => (await chain.read<string>(module, "get_compliance_address", [sc.address(token)])) === compliance,
    }),
  );

  if (info.needsIdentityRegistry) {
    steps.push(
      invokeStep({
        key: `${k}:irs`,
        title: `Connect the ${info.label} rule to the identity registry`,
        detail: "The rule looks up identities and countries in this registry.",
        call: moduleCalls.setIdentityRegistry(module, token, identityRegistry, operator),
        isDone: async (chain) => {
          const v = await chain.readPersistentEntry(module, moduleRegistryKey(token));
          return v !== null && native<string>(v) === identityRegistry;
        },
      }),
    );
  }

  if (config.kind === "max_balance" && args.preset?.identityBalances?.length) {
    for (const { identity, balance } of args.preset.identityBalances) {
      steps.push(
        invokeStep({
          key: `${k}:preset:${identity}`,
          title: "Load an existing holder balance",
          detail: `Records that identity ${identity} already holds ${formatAmount(balance, decimals)} tokens, so the rule's books start correct.`,
          call: moduleCalls.presetIdBalance(module, token, identity, balance, operator),
          isDone: async (chain) =>
            BigInt(await chain.read<bigint>(module, "get_id_balance", [sc.address(token), sc.address(identity)])) === balance,
        }),
      );
    }
  }
  if (config.kind === "supply_limit" && args.preset?.supply && args.preset.supply > 0n) {
    const supply = args.preset.supply;
    steps.push(
      invokeStep({
        key: `${k}:preset-supply`,
        title: "Load the current supply",
        detail: `Records the existing supply of ${formatAmount(supply, decimals)} tokens.`,
        call: moduleCalls.presetSupplyCount(module, token, supply, operator),
        isDone: async (chain) => BigInt(await chain.read<bigint>(module, "get_supply_count", [sc.address(token)])) === supply,
      }),
    );
  }

  steps.push(...modulePolicySteps({ module, token, operator, config, decimals }));

  for (const hook of info.hooks) {
    steps.push(
      invokeStep({
        key: `${k}:hook:${hook}`,
        title: `Turn on the ${info.label} rule for ${HOOK_LABELS[hook]}`,
        detail: `Registers the rule on the ${hook} hook. From the next operation it is enforced.`,
        call: complianceCalls.addModuleTo(compliance, hook, module, operator),
        isDone: (chain) => chain.read<boolean>(compliance, "is_module_registered", [sc.unitEnum(hook), sc.address(module)]),
      }),
    );
  }
  return steps;
}

/** Steps that make a module's policy match `config` (used at setup and when editing a rule). */
export function modulePolicySteps(args: {
  module: string;
  token: string;
  operator: string;
  config: ModuleConfig;
  decimals?: number;
}): PlannedStep[] {
  const { module, token, operator, config } = args;
  const decimals = args.decimals ?? 7;
  const k = `module:${config.kind}`;
  const t = sc.address(token);
  switch (config.kind) {
    case "country_allow":
      return config.countries.map((c) =>
        invokeStep({
          key: `${k}:country:${c}`,
          title: `Allow country ${c}`,
          detail: `Recipients with country code ${c} may receive tokens.`,
          call: moduleCalls.addAllowedCountry(module, token, c, operator),
          isDone: (chain) => chain.read<boolean>(module, "is_country_allowed", [t, sc.u32(c)]),
        }),
      );
    case "country_restrict":
      return config.countries.map((c) =>
        invokeStep({
          key: `${k}:country:${c}`,
          title: `Restrict country ${c}`,
          detail: `Recipients with country code ${c} may not receive tokens.`,
          call: moduleCalls.addCountryRestriction(module, token, c, operator),
          isDone: (chain) => chain.read<boolean>(module, "is_country_restricted", [t, sc.u32(c)]),
        }),
      );
    case "transfer_allow":
      return config.users.map((u) =>
        invokeStep({
          key: `${k}:user:${u}`,
          title: "Add a wallet to the transfer allowlist",
          detail: `Transfers to or from ${u} pass this rule.`,
          call: moduleCalls.allowUser(module, token, u, operator),
          isDone: (chain) => chain.read<boolean>(module, "is_user_allowed", [t, sc.address(u)]),
        }),
      );
    case "initial_lockup_period":
      return [
        invokeStep({
          key: `${k}:period`,
          title: `Set the lock-up period to ${config.ledgers} ledgers`,
          detail: "Tokens minted from now on are locked for this many ledgers (about 5 seconds each).",
          call: moduleCalls.setLockupPeriod(module, token, config.ledgers, operator),
          isDone: async (chain) => (await chain.read<number>(module, "get_lockup_period", [t])) === config.ledgers,
        }),
      ];
    case "max_balance":
      return [
        invokeStep({
          key: `${k}:max`,
          title: `Set the maximum balance to ${formatAmount(BigInt(config.max), decimals)}`,
          detail: "No identity may hold more than this across all its wallets.",
          call: moduleCalls.setMaxBalance(module, token, BigInt(config.max), operator),
          isDone: async (chain) => BigInt(await chain.read<bigint>(module, "get_max_balance", [t])) === BigInt(config.max),
        }),
      ];
    case "supply_limit":
      return [
        invokeStep({
          key: `${k}:limit`,
          title: `Set the supply limit to ${formatAmount(BigInt(config.limit), decimals)}`,
          detail: "Mints that would push total supply above this are refused.",
          call: moduleCalls.setSupplyLimit(module, token, BigInt(config.limit), operator),
          isDone: async (chain) =>
            BigInt(await chain.read<bigint>(module, "get_supply_limit", [t])) === BigInt(config.limit),
        }),
      ];
    case "time_transfers_limits":
      return config.limits.map((l) =>
        invokeStep({
          key: `${k}:window:${l.duration}`,
          title: `Limit transfers to ${formatAmount(BigInt(l.value), decimals)} per ${l.duration} ledgers`,
          detail: "Each identity may send at most this amount within the window.",
          call: moduleCalls.setTimeTransferLimit(module, token, { duration: l.duration, value: BigInt(l.value) }, operator),
          isDone: async (chain) => {
            const limits = await chain.read<{ limit_duration: number; limit_value: bigint }[]>(
              module,
              "get_time_transfer_limits",
              [t],
            );
            return limits.some((x) => x.limit_duration === l.duration && BigInt(x.limit_value) === BigInt(l.value));
          },
        }),
      );
  }
}

/** Storage key under which a module keeps its identity registry address for a token. */
export function moduleRegistryKey(token: string): xdr.ScVal {
  return sc.vec([sc.symbol("Registry"), sc.address(token)]);
}
