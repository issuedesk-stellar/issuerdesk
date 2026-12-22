import { createHash } from "node:crypto";

import { Address, StrKey, hash, scValToNative, xdr } from "@stellar/stellar-sdk";

import type { ChainClient, EntryTtl, ReadResult, TxResult } from "../src/chain.js";
import { toHex } from "../src/bytes.js";
import type { ContractKind } from "../src/kinds.js";
import { LOCAL } from "../src/network.js";
import type { Signer } from "../src/signer.js";
import { WASM } from "../src/wasm-hashes.js";

/**
 * An in-memory ledger that interprets the real operations the SDK builds
 * (WASM uploads, deterministic deployments, contract calls) with the state
 * semantics of the example contracts that deployment and discovery depend on.
 */
interface FakeContract {
  kind: ContractKind;
  args: unknown[];
  state: Record<string, unknown>;
}

const KIND_BY_HASH = new Map<string, ContractKind>(
  Object.entries(WASM).map(([kind, w]) => [w.sha256, kind as ContractKind]),
);

export class ContractPanic extends Error {
  constructor(readonly code: number) {
    super(`HostError: Error(Contract, #${code})`);
  }
}

export class FakeChain implements ChainClient {
  readonly network = LOCAL;
  readonly codes = new Set<string>();
  readonly contracts = new Map<string, FakeContract>();
  readonly applied: string[] = [];
  submits = 0;
  /** Throw on this submit number before the operation is applied (network failure). */
  failBefore: number | null = null;
  /** Apply the operation on this submit number, then throw (confirmation lost). */
  failAfter: number | null = null;
  ledger = 1000;

  async submit(_signer: Signer, op: xdr.Operation): Promise<TxResult> {
    const n = ++this.submits;
    if (n === this.failBefore) throw new Error("simulated network failure");
    const label = this.apply(op);
    this.applied.push(label);
    this.ledger += 1;
    if (n === this.failAfter) throw new Error("simulated lost confirmation");
    return { hash: createHash("sha256").update(`${n}:${label}`).digest("hex"), ledger: this.ledger };
  }

  private apply(op: xdr.Operation): string {
    const body = op.body;
    if (body.type !== "invokeHostFunction") throw new Error("unsupported operation");
    const fn = body.invokeHostFunctionOp.hostFunction;
    switch (fn.type) {
      case "hostFunctionTypeUploadContractWasm": {
        const sha = createHash("sha256").update(fn.wasm as unknown as Uint8Array).digest("hex");
        this.codes.add(sha);
        return `upload:${KIND_BY_HASH.get(sha) ?? sha}`;
      }
      case "hostFunctionTypeCreateContractV2": {
        const args = fn.createContractV2;
        const preimage = args.contractIdPreimage;
        if (preimage.type !== "contractIdPreimageFromAddress") throw new Error("unsupported preimage");
        const deployer = Address.fromScAddress(preimage.fromAddress.address).toString();
        const id = idFor(this.network.networkPassphrase, deployer, preimage.fromAddress.salt as unknown as Uint8Array);
        const exec = args.executable;
        if (exec.type !== "contractExecutableWasm") throw new Error("unsupported executable");
        const sha = toHex(exec.wasmHash.value as unknown as Uint8Array);
        if (!this.codes.has(sha)) throw new Error("HostError: wasm not uploaded");
        if (this.contracts.has(id)) throw new Error("HostError: contract already exists");
        const kind = KIND_BY_HASH.get(sha);
        if (!kind) throw new Error("unknown wasm");
        this.contracts.set(id, { kind, args: args.constructorArgs.map((a) => scValToNative(a)), state: {} });
        return `deploy:${kind}`;
      }
      case "hostFunctionTypeInvokeContract": {
        const inv = fn.invokeContract;
        const id = Address.fromScAddress(inv.contractAddress).toString();
        const method = inv.functionName.toString();
        this.call(id, method, inv.args.map((a) => scValToNative(a)), true);
        return `${method}@${this.contracts.get(id)!.kind}`;
      }
      default:
        throw new Error(`unsupported host function ${fn.type}`);
    }
  }

  private get(id: string): FakeContract {
    const c = this.contracts.get(id);
    if (!c) throw new Error(`HostError: contract ${id} does not exist`);
    return c;
  }

  /** Executes a contract function against the fake state. */
  call(id: string, method: string, args: unknown[], write: boolean): unknown {
    const c = this.get(id);
    const s = c.state;
    const list = <T>(key: string): T[] => (s[key] ??= []) as T[];
    const map = <T>(key: string): Record<string, T> => (s[key] ??= {}) as Record<string, T>;
    const ensureWrite = () => {
      if (!write) throw new Error("write in read-only call");
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const a = args as any[];

    const override = (s.overrides as Record<string, unknown> | undefined)?.[method];
    if (override instanceof ContractPanic) throw override;
    if (override !== undefined) return override;

    // Like the real example, the identity registry uses AccessControl
    // internally but does not export its getters.
    if (c.kind === "identity_registry" && (method === "get_admin" || method === "has_role")) {
      throw new Error(`HostError: trying to invoke non-existent contract function ${method}`);
    }

    switch (method) {
      // AccessControl / Ownable
      case "get_admin":
        return c.kind === "token" ? c.args[2] : c.args[0];
      case "get_owner":
        return c.kind === "token" ? null : c.args[0];
      case "has_role":
        return a[0] === (c.kind === "token" ? c.args[3] : c.args[1]) ? 0 : null;
      // Claim topics and issuers
      case "add_claim_topic":
        ensureWrite();
        if (list<number>("topics").includes(a[0])) throw new ContractPanic(372);
        list<number>("topics").push(a[0]);
        return;
      case "get_claim_topics":
        return list<number>("topics");
      case "add_trusted_issuer":
        ensureWrite();
        if (map<number[]>("issuers")[a[0]]) throw new ContractPanic(373);
        map<number[]>("issuers")[a[0]] = a[1];
        return;
      case "is_trusted_issuer":
        return a[0] in map("issuers");
      case "get_trusted_issuers":
        return Object.keys(map("issuers"));
      case "get_claim_topics_and_issuers": {
        const out = new Map<number, string[]>();
        for (const t of list<number>("topics")) {
          out.set(
            t,
            Object.entries(map<number[]>("issuers"))
              .filter(([, topics]) => topics.includes(t))
              .map(([i]) => i),
          );
        }
        return out;
      }
      // Claim issuer
      case "allow_key":
        ensureWrite();
        list<string>("keys").push(`${toHex(a[0])}|${a[1]}|${a[2]}`);
        return;
      case "is_key_allowed":
        return list<string>("keys").includes(`${toHex(a[0])}|${a[1]}|${a[2]}`);
      // Token binder
      case "bind_token":
        ensureWrite();
        if (list<string>("linked").includes(a[0])) throw new ContractPanic(331);
        list<string>("linked").push(a[0]);
        return;
      case "linked_tokens":
        return list<string>("linked");
      // Verifier
      case "identity_registry_storage":
        return c.args[2];
      case "claim_topics_and_issuers":
        return c.args[3];
      // Compliance
      case "add_module_to": {
        ensureWrite();
        const hook = (a[0] as unknown as string[])[0]!;
        const mods = (map<string[]>("hooks")[hook] ??= []);
        if (mods.includes(a[1])) throw new ContractPanic(360);
        mods.push(a[1]);
        return;
      }
      case "is_module_registered":
        return (map<string[]>("hooks")[(a[0] as unknown as string[])[0]!] ?? []).includes(a[1]);
      case "get_modules_for_hook":
        return map<string[]>("hooks")[(a[0] as unknown as string[])[0]!] ?? [];
      // Token
      case "name":
        if (c.kind === "token") return c.args[0];
        if (MODULE_NAMES[c.kind]) return MODULE_NAMES[c.kind];
        throw new Error(`HostError: ${c.kind} has no function name`);
      case "symbol":
        return c.args[1];
      case "decimals":
        return 7;
      case "compliance":
        return c.args[4];
      case "identity_verifier":
        return c.args[5];
      case "paused":
        return false;
      case "total_supply":
        return 0n;
      // Modules
      case "set_compliance_address":
        ensureWrite();
        map<string>("compliance")[a[0]] = a[1];
        return;
      case "get_compliance_address": {
        const v = map<string>("compliance")[a[0]];
        if (!v) throw new ContractPanic(398);
        return v;
      }
      case "set_identity_registry_storage":
        ensureWrite();
        map<string>("irs")[a[0]] = a[1];
        return;
      case "add_allowed_country":
      case "add_country_restriction":
        ensureWrite();
        list<string>("countries").push(`${a[0]}|${a[1]}`);
        return;
      case "is_country_allowed":
      case "is_country_restricted":
        return list<string>("countries").includes(`${a[0]}|${a[1]}`);
      case "allow_user":
        ensureWrite();
        list<string>("users").push(`${a[0]}|${a[1]}`);
        return;
      case "is_user_allowed":
        return list<string>("users").includes(`${a[0]}|${a[1]}`);
      case "set_lockup_period":
        ensureWrite();
        map<number>("period")[a[0]] = a[1];
        return;
      case "get_lockup_period":
        return map<number>("period")[a[0]] ?? 0;
      case "set_max_balance":
        ensureWrite();
        map<bigint>("max")[a[0]] = a[1];
        return;
      case "get_max_balance":
        return map<bigint>("max")[a[0]] ?? 0n;
      case "set_supply_limit":
        ensureWrite();
        map<bigint>("limit")[a[0]] = a[1];
        return;
      case "get_supply_limit":
        return map<bigint>("limit")[a[0]] ?? 0n;
      case "get_supply_count":
        return map<bigint>("supply")[a[0]] ?? 0n;
      case "preset_supply_count":
        ensureWrite();
        map<bigint>("supply")[a[0]] = a[1];
        return;
      case "preset_id_balance":
        ensureWrite();
        map<bigint>("idBalance")[`${a[0]}|${a[1]}`] = a[2];
        return;
      case "get_id_balance":
        return map<bigint>("idBalance")[`${a[0]}|${a[1]}`] ?? 0n;
      case "set_time_transfer_limit":
        ensureWrite();
        (map<unknown[]>("windows")[a[0]] ??= []).push(a[1]);
        return;
      case "get_time_transfer_limits":
        return map<unknown[]>("windows")[a[0]] ?? [];
      default:
        throw new Error(`fake chain: ${c.kind}.${method} is not modelled`);
    }
  }

  async tryRead<T>(contractId: string, method: string, args: xdr.ScVal[] = []): Promise<ReadResult<T>> {
    try {
      return { ok: true, value: this.call(contractId, method, args.map((a) => scValToNative(a)), false) as T };
    } catch (err) {
      const code = err instanceof ContractPanic ? err.code : null;
      return { ok: false, code, message: (err as Error).message };
    }
  }

  async read<T>(contractId: string, method: string, args: xdr.ScVal[] = []): Promise<T> {
    const res = await this.tryRead<T>(contractId, method, args);
    if (!res.ok) throw new Error(res.message);
    return res.value;
  }

  async simulate(): Promise<ReadResult<xdr.ScVal | undefined>> {
    throw new Error("fake chain does not simulate");
  }

  async contractExists(contractId: string): Promise<boolean> {
    return this.contracts.has(contractId);
  }

  async contractInstanceTtl(contractId: string): Promise<EntryTtl> {
    const c = this.contracts.get(contractId);
    return c
      ? { exists: true, liveUntilLedger: (c.state.liveUntil as number | undefined) ?? this.ledger + 3_000_000 }
      : { exists: false, liveUntilLedger: null };
  }

  async codeExists(sha: string): Promise<boolean> {
    return this.codes.has(sha);
  }

  async contractWasmHash(contractId: string): Promise<string | null> {
    const c = this.contracts.get(contractId);
    return c ? ((c.state.wasmHash as string | undefined) ?? WASM[c.kind].sha256) : null;
  }

  async readPersistentEntry(contractId: string, key: xdr.ScVal): Promise<xdr.ScVal | null> {
    const k = scValToNative(key) as [string, string, string?];
    const c = this.contracts.get(contractId);
    if (!c) return null;
    if (k[0] === "HasRole") {
      const manager = c.kind === "token" ? c.args[3] : c.args[1];
      return k[1] === manager && k[2] === "manager" ? xdr.ScVal.scvU32(0) : null;
    }
    if (k[0] !== "Registry") return null;
    const irs = (c.state.irs as Record<string, string> | undefined)?.[k[1]];
    return irs ? Address.fromString(irs).toScVal() : null;
  }

  async readInstanceEntry(contractId: string, key: xdr.ScVal): Promise<xdr.ScVal | null> {
    const k = scValToNative(key) as [string];
    const c = this.contracts.get(contractId);
    if (!c || k[0] !== "Admin") return null;
    return Address.fromString((c.kind === "token" ? c.args[2] : c.args[0]) as string).toScVal();
  }

  async latestLedger(): Promise<number> {
    return this.ledger;
  }

  async latestLedgerInfo(): Promise<{ sequence: number; timestamp: number }> {
    return { sequence: this.ledger, timestamp: 1_800_000_000 + this.ledger * 5 };
  }

  /** Test helper: make `method` on a contract return `value` (or throw a ContractPanic). */
  override(contractId: string, method: string, value: unknown): void {
    const st = this.get(contractId).state;
    ((st.overrides ??= {}) as Record<string, unknown>)[method] = value;
  }

  /** Test helper: remove a binding or setting to simulate a broken deployment. */
  mutate(contractId: string, fn: (state: Record<string, unknown>) => void): void {
    fn(this.get(contractId).state);
  }
}

const MODULE_NAMES: Partial<Record<ContractKind, string>> = {
  country_allow: "CountryAllowModule",
  country_restrict: "CountryRestrictModule",
  initial_lockup_period: "InitialLockupPeriodModule",
  max_balance: "MaxBalanceModule",
  supply_limit: "SupplyLimitModule",
  time_transfers_limits: "TimeTransfersLimitsModule",
  transfer_allow: "TransferAllowModule",
};

function idFor(passphrase: string, deployer: string, salt: Uint8Array): string {
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(passphrase) as never,
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({ address: Address.fromString(deployer).toScAddress(), salt: salt as never }),
      ),
    }),
  );
  return StrKey.encodeContract(hash(preimage.toXDR()));
}
