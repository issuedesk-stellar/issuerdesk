import { toHex } from "../bytes.js";
import type { ChainClient } from "../chain.js";
import { mapLimit } from "../chain.js";
import { moduleRegistryKey } from "../deploy/steps.js";
import type { TokenDiscovery } from "../discovery.js";
import { checkClaim, readClaims, readRegistration } from "../investors.js";
import { sc } from "../scval.js";
import type { CheckedOperation, LockState, ModuleDetails, ModuleState, PartyState, TransferState } from "./state.js";

export interface TransferQuery {
  operation: CheckedOperation;
  token: string;
  /** Sender wallet; ignored for a mint. */
  from?: string;
  to: string;
  amount: bigint;
}

/**
 * Reads, over RPC, every value the token, identity verifier and rule modules
 * look at for this operation. Mirrors the Rust reader used to generate the
 * test fixtures, so the evaluator sees the same shape in tests and in use.
 */
export async function readTransferState(chain: ChainClient, q: TransferQuery, d: TokenDiscovery): Promise<TransferState> {
  if (!d.token || !d.identityRegistry) throw new Error("The token's identity registry could not be found; run the health check.");
  const transfer = q.operation === "transfer";
  if (transfer && !q.from) throw new Error("A transfer needs a sender.");
  const hook = transfer ? "Transferred" : "Created";
  const registry = d.identityRegistry;

  const [ledger, paused, to, from] = await Promise.all([
    chain.latestLedgerInfo(),
    chain.read<boolean>(q.token, "paused"),
    readParty(chain, q.token, registry, d, q.to),
    transfer ? readParty(chain, q.token, registry, d, q.from!) : Promise.resolve(null),
  ]);

  const modules = d.modules.filter((m) => m.hooks.includes(hook));
  const states = await mapLimit(modules, 3, (m) => readModule(chain, q, m.address, m.kind, m.name ?? "", d, from, to));

  return {
    operation: q.operation,
    token: q.token,
    amount: q.amount.toString(),
    ledger,
    paused,
    from,
    to,
    requiredTopics: d.topics,
    modules: states,
  };
}

async function readParty(chain: ChainClient, token: string, registry: string, d: TokenDiscovery, wallet: string): Promise<PartyState> {
  const a = [sc.address(wallet)];
  const [balance, frozenTokens, addressFrozen, reg] = await Promise.all([
    chain.read<bigint>(token, "balance", a),
    chain.read<bigint>(token, "get_frozen_tokens", a),
    chain.read<boolean>(token, "is_frozen", a),
    readRegistration(chain, registry, wallet),
  ]);
  const claims: PartyState["claims"] = [];
  if (reg) {
    const topics = d.topics.map((t) => t.topic);
    for (const c of await readClaims(chain, reg.identity, topics)) {
      const validation = await checkClaim(chain, reg.identity, c);
      let keyAllowed: boolean | null = null;
      if (c.signature.length >= 32 && d.claimTopicsAndIssuers) {
        const k = await chain.tryRead<boolean>(c.issuer, "is_key_allowed", [
          sc.bytes(c.signature.slice(0, 32)),
          sc.address(d.claimTopicsAndIssuers),
          sc.u32(c.topic),
        ]);
        keyAllowed = k.ok ? k.value : null;
      }
      claims.push({
        topic: c.topic,
        issuer: c.issuer,
        scheme: c.scheme,
        data: toHex(c.data),
        validUntil: c.validUntil === null ? null : Number(c.validUntil),
        keyAllowed,
        validation: validation.ok ? { ok: true } : { ok: false, code: validation.code },
      });
    }
  }
  return {
    address: wallet,
    balance: BigInt(balance).toString(),
    frozenTokens: BigInt(frozenTokens).toString(),
    addressFrozen,
    identity: reg?.identity ?? null,
    countries: reg?.countries.map((c) => c.code) ?? [],
    claims,
  };
}

async function readModule(
  chain: ChainClient,
  q: TransferQuery,
  address: string,
  kind: TokenDiscovery["modules"][number]["kind"],
  name: string,
  d: TokenDiscovery,
  from: PartyState | null,
  to: PartyState,
): Promise<ModuleState> {
  const t = sc.address(q.token);
  const ca = await chain.tryRead<string>(address, "get_compliance_address", [t]);
  const irsSet = (await chain.readPersistentEntry(address, moduleRegistryKey(q.token))) !== null;
  const health = d.contracts.find((c) => c.address === address);
  let details: ModuleDetails = {};
  switch (kind) {
    case "country_allow":
    case "country_restrict": {
      const fn = kind === "country_allow" ? "is_country_allowed" : "is_country_restricted";
      const countries = [];
      for (const country of to.countries) {
        countries.push({ country, listed: await chain.read<boolean>(address, fn, [t, sc.u32(country)]) });
      }
      details = { countries };
      break;
    }
    case "transfer_allow":
      details = {
        fromAllowed: from ? await chain.read<boolean>(address, "is_user_allowed", [t, sc.address(from.address)]) : null,
        toAllowed: await chain.read<boolean>(address, "is_user_allowed", [t, sc.address(to.address)]),
      };
      break;
    case "initial_lockup_period": {
      const locks = async (wallet: string): Promise<LockState> => {
        const v = await chain.read<{ locks: { amount: bigint; release_ledger: number }[]; total_locked: bigint }>(
          address,
          "get_locked_details",
          [t, sc.address(wallet)],
        );
        return {
          totalLocked: BigInt(v.total_locked).toString(),
          locks: v.locks.map((l) => ({ amount: BigInt(l.amount).toString(), releaseLedger: Number(l.release_ledger) })),
        };
      };
      details = {
        period: Number(await chain.read<number>(address, "get_lockup_period", [t])),
        fromLocks: from ? await locks(from.address) : null,
        toLocks: await locks(to.address),
      };
      break;
    }
    case "max_balance": {
      const bal = async (p: PartyState | null) =>
        p?.identity ? BigInt(await chain.read<bigint>(address, "get_id_balance", [t, sc.address(p.identity)])).toString() : null;
      details = {
        max: BigInt(await chain.read<bigint>(address, "get_max_balance", [t])).toString(),
        fromIdentityBalance: await bal(from),
        toIdentityBalance: await bal(to),
        presetCompleted: await chain.read<boolean>(address, "is_preset_completed", [t]),
      };
      break;
    }
    case "supply_limit":
      details = {
        limit: BigInt(await chain.read<bigint>(address, "get_supply_limit", [t])).toString(),
        count: BigInt(await chain.read<bigint>(address, "get_supply_count", [t])).toString(),
      };
      break;
    case "time_transfers_limits": {
      const limits = await chain.read<{ limit_duration: number; limit_value: bigint }[]>(address, "get_time_transfer_limits", [t]);
      const out = [];
      for (const l of limits) {
        const counter = from?.identity
          ? await chain.read<{ value: bigint; deadline: number }>(address, "get_transfer_counter", [
              t,
              sc.address(from.identity),
              sc.u32(Number(l.limit_duration)),
            ])
          : null;
        out.push({
          duration: Number(l.limit_duration),
          value: BigInt(l.limit_value).toString(),
          counter: counter ? { value: BigInt(counter.value).toString(), deadline: Number(counter.deadline) } : null,
        });
      }
      details = { limits: out };
      break;
    }
    default:
      break;
  }
  return {
    address,
    name,
    kind: kind ?? "unknown",
    codeVerified: health?.codeVerified ?? null,
    complianceBound: ca.ok && ca.value === d.compliance,
    irsSet,
    details,
  };
}
