import { rpc, scValToNative, xdr } from "@stellar/stellar-sdk";

import { formatAmount } from "./amounts.js";
import { shortAddress } from "./address.js";
import { withRetry, type RpcChain } from "./chain.js";
import type { TokenDiscovery } from "./discovery.js";
import { MODULES } from "./kinds.js";

/**
 * The audit log is built only from contract events on the chain. Stellar RPC
 * keeps events for a limited window (about 7 days on testnet); the log says
 * from which ledger it is complete. A scheduled job can export events to a
 * file before they leave the window (see `issuerdesk log-export`).
 */

export type EventCategory = "tokens" | "freeze" | "recovery" | "identity" | "proofs" | "rules" | "roles" | "setup" | "other";

export interface LogEvent {
  /** RPC event id; unique and ordered. */
  id: string;
  ledger: number;
  closedAt: string;
  txHash: string;
  contract: string;
  /** What the emitting contract is for this token: token, compliance, a module kind, ... */
  source: string;
  name: string;
  category: EventCategory;
  /** One plain sentence. */
  summary: string;
  /** Wallets and contracts the event mentions, for filtering. */
  parties: string[];
  /** Decoded topics after the name, and the decoded data, as JSON-safe values. */
  topics: unknown[];
  data: unknown;
}

export interface LogPage {
  events: LogEvent[];
  /** Pass back to continue; null when the end of the retained window was reached. */
  cursor: string | null;
  latestLedger: number;
  /** Oldest ledger the RPC still has events for. */
  oldestLedger: number;
}

/** Contracts whose events belong to the token's log, with their role. */
export function logSources(d: TokenDiscovery): { address: string; source: string }[] {
  const out: { address: string; source: string }[] = [];
  const push = (address: string | null, source: string) => {
    if (address && !out.some((o) => o.address === address)) out.push({ address, source });
  };
  push(d.token?.address ?? null, "token");
  push(d.compliance, "compliance");
  push(d.identityRegistry, "identity_registry");
  push(d.claimTopicsAndIssuers, "claim_topics_and_issuers");
  push(d.identityVerifier, "identity_verifier");
  for (const m of d.modules) push(m.address, m.kind ?? "unknown_module");
  for (const i of d.issuers) push(i, "claim_issuer");
  return out;
}

/** RPC accepts at most 5 filters of at most 5 contracts each. */
const MAX_CONTRACTS = 25;

export async function fetchLogPage(
  chain: RpcChain,
  d: TokenDiscovery,
  opts: { startLedger?: number; cursor?: string; limit?: number },
): Promise<LogPage> {
  const sources = logSources(d).slice(0, MAX_CONTRACTS);
  const filters: rpc.Api.EventFilter[] = [];
  for (let i = 0; i < sources.length; i += 5) {
    filters.push({ type: "contract", contractIds: sources.slice(i, i + 5).map((s) => s.address) });
  }
  const health = await withRetry(() => chain.server.getHealth());
  const oldest = health.oldestLedger ?? 0;
  const limit = opts.limit ?? 200;
  const req = opts.cursor
    ? { filters, cursor: opts.cursor, limit }
    : { filters, startLedger: Math.max(opts.startLedger ?? oldest, oldest), limit };
  const res = await withRetry(() => chain.server.getEvents(req as rpc.Server.GetEventsRequest));
  const token = d.token?.address ?? "";
  const events: LogEvent[] = [];
  for (const e of res.events) {
    const contract = typeof e.contractId === "string" ? e.contractId : (e.contractId?.contractId() ?? "");
    const source = sources.find((s) => s.address === contract)?.source ?? "other";
    const ev = decodeEvent(
      {
        id: e.id,
        ledger: e.ledger,
        closedAt: e.ledgerClosedAt,
        txHash: e.txHash,
        contract,
        topic: e.topic,
        value: e.value,
      },
      source,
      d.token?.decimals ?? 7,
    );
    // Modules and claim issuers can serve several tokens; keep this token's events.
    if (source !== "token" && isTokenScoped(ev.name) && ev.topics[0] !== token) continue;
    events.push(ev);
  }
  // The RPC may stop a page early (it scans a bounded ledger range); continue
  // until the cursor has passed the latest ledger.
  const more = res.cursor !== "" && cursorLedger(res.cursor) < res.latestLedger;
  return { events, cursor: more ? res.cursor : null, latestLedger: res.latestLedger, oldestLedger: oldest };
}

/** Reads every retained event from `startLedger` on, page by page. */
export async function fetchLog(
  chain: RpcChain,
  d: TokenDiscovery,
  opts: { startLedger?: number; maxPages?: number; signal?: AbortSignal } = {},
): Promise<{ events: LogEvent[]; completeFrom: number; latestLedger: number; truncated: boolean }> {
  const events: LogEvent[] = [];
  let page = await fetchLogPage(chain, d, opts.startLedger !== undefined ? { startLedger: opts.startLedger } : {});
  const completeFrom = Math.max(opts.startLedger ?? 0, page.oldestLedger);
  events.push(...page.events);
  let pages = 1;
  while (page.cursor && pages < (opts.maxPages ?? 50)) {
    if (opts.signal?.aborted) break;
    page = await fetchLogPage(chain, d, { cursor: page.cursor });
    events.push(...page.events);
    pages++;
  }
  return { events, completeFrom, latestLedger: page.latestLedger, truncated: page.cursor !== null };
}

/** Ledger sequence encoded in an RPC event cursor (a TOID: ledger in the high 32 bits). */
export function cursorLedger(cursor: string): number {
  const head = cursor.split("-")[0] ?? "0";
  return Number(BigInt(head) >> 32n);
}

const TOKEN_SCOPED = new Set([
  "country_allowed",
  "country_unallowed",
  "country_restricted",
  "country_unrestricted",
  "user_allowed",
  "user_disallowed",
  "lockup_period_set",
  "lockup_state_preset",
  "max_balance_set",
  "id_balance_preset",
  "supply_limit_set",
  "supply_count_updated",
  "preset_completed",
  "time_transfer_limit_set",
  "time_transfer_limit_removed",
]);
const isTokenScoped = (name: string) => TOKEN_SCOPED.has(name);

export interface RawEvent {
  id: string;
  ledger: number;
  closedAt: string;
  txHash: string;
  contract: string;
  topic: xdr.ScVal[];
  value: xdr.ScVal;
}

const safe = (v: xdr.ScVal): unknown => {
  try {
    return jsonSafe(scValToNative(v));
  } catch {
    return v.toXDR("base64");
  }
};

function jsonSafe(v: unknown): unknown {
  if (typeof v === "bigint") return v.toString();
  if (v instanceof Uint8Array) return Array.from(v, (b) => b.toString(16).padStart(2, "0")).join("");
  if (Array.isArray(v)) return v.map(jsonSafe);
  if (v instanceof Map) return Object.fromEntries([...v.entries()].map(([k, x]) => [String(k), jsonSafe(x)]));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, jsonSafe(x)]));
  return v;
}

export function decodeEvent(e: RawEvent, source: string, decimals = 7): LogEvent {
  const [head, ...rest] = e.topic;
  const name = head ? String(safe(head)) : "";
  const topics = rest.map(safe);
  const data = safe(e.value);
  const { category, summary } = describe(name, topics, data, decimals, source);
  const parties = [...new Set([...topics, ...Object.values(isRecord(data) ? data : {})].filter(isAddress))];
  return { id: e.id, ledger: e.ledger, closedAt: e.closedAt, txHash: e.txHash, contract: e.contract, source, name, category, summary, parties, topics, data };
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isAddress = (v: unknown): v is string => typeof v === "string" && /^[GCM][A-Z2-7]{55}$/.test(v);

function describe(
  name: string,
  t: unknown[],
  data: unknown,
  decimals: number,
  source: string,
): { category: EventCategory; summary: string } {
  const a = (i: number) => (typeof t[i] === "string" ? shortAddress(t[i] as string) : String(t[i] ?? "?"));
  const d = isRecord(data) ? data : {};
  const amt = (v: unknown) => {
    try {
      return formatAmount(BigInt(v as string), decimals);
    } catch {
      return String(v);
    }
  };
  const label = source in MODULES ? MODULES[source as keyof typeof MODULES].label : source.replaceAll("_", " ");
  switch (name) {
    case "mint":
      return { category: "tokens", summary: `Minted ${amt(d.amount)} to ${a(0)}.` };
    case "burn":
      return { category: "tokens", summary: `Burned ${amt(d.amount)} from ${a(0)}.` };
    case "transfer":
      return { category: "tokens", summary: `Transferred ${amt(isRecord(data) ? d.amount : data)} from ${a(0)} to ${a(1)}.` };
    case "address_frozen":
      return { category: "freeze", summary: `${t[1] ? "Froze" : "Unfroze"} wallet ${a(0)}.` };
    case "tokens_frozen":
      return { category: "freeze", summary: `Froze ${amt(d.amount)} of ${a(0)}.` };
    case "tokens_unfrozen":
      return { category: "freeze", summary: `Unfroze ${amt(d.amount)} of ${a(0)}.` };
    case "recovery_success":
      return { category: "recovery", summary: `Recovered the balance of ${a(0)} to ${a(1)}.` };
    case "identity_recovered":
      return { category: "recovery", summary: `Moved the identity of ${a(0)} to ${a(1)}.` };
    case "paused":
      return { category: "tokens", summary: "Paused the token." };
    case "unpaused":
      return { category: "tokens", summary: "Unpaused the token." };
    case "identity_stored":
      return { category: "identity", summary: `Registered wallet ${a(0)} with identity ${a(1)}.` };
    case "identity_unstored":
      return { category: "identity", summary: `Removed wallet ${a(0)} from the registry.` };
    case "country_data_added":
    case "country_data_modified":
    case "country_data_removed": {
      const code = countryOf(d.country_data);
      const verb = name.endsWith("added") ? "Added" : name.endsWith("modified") ? "Changed" : "Removed";
      return { category: "identity", summary: `${verb} country ${code ?? "?"} for ${a(0)}.` };
    }
    case "claim_topic_added":
      return { category: "proofs", summary: `Required proof topic ${t[0]}.` };
    case "claim_topic_removed":
      return { category: "proofs", summary: `Stopped requiring proof topic ${t[0]}.` };
    case "trusted_issuer_added":
      return { category: "proofs", summary: `Trusted claim issuer ${a(0)}.` };
    case "trusted_issuer_removed":
      return { category: "proofs", summary: `Stopped trusting claim issuer ${a(0)}.` };
    case "issuer_topics_updated":
      return { category: "proofs", summary: `Changed the topics claim issuer ${a(0)} is trusted for.` };
    case "key_allowed":
      return { category: "proofs", summary: `Allowed a signing key for topic ${String(d.claim_topic ?? "?")}.` };
    case "key_removed":
      return { category: "proofs", summary: `Removed a signing key for topic ${String(d.claim_topic ?? "?")}.` };
    case "claim_revoked":
      return { category: "proofs", summary: `${t[2] ? "Revoked" : "Restored"} a topic ${t[1]} proof of identity ${a(0)}.` };
    case "signatures_invalidated":
      return { category: "proofs", summary: `Invalidated earlier topic ${t[1]} signatures for identity ${a(0)}.` };
    case "module_added":
      return { category: "rules", summary: `Turned on a rule module for ${hookName(t[0])}: ${shortAddress(String(d.module))}.` };
    case "module_removed":
      return { category: "rules", summary: `Turned off a rule module for ${hookName(t[0])}: ${shortAddress(String(d.module))}.` };
    case "country_allowed":
      return { category: "rules", summary: `${label}: allowed country ${String(d.country)}.` };
    case "country_unallowed":
      return { category: "rules", summary: `${label}: removed country ${String(d.country)}.` };
    case "country_restricted":
      return { category: "rules", summary: `${label}: restricted country ${String(d.country)}.` };
    case "country_unrestricted":
      return { category: "rules", summary: `${label}: lifted the restriction on country ${String(d.country)}.` };
    case "user_allowed":
      return { category: "rules", summary: `${label}: added ${shortAddress(String(d.user))}.` };
    case "user_disallowed":
      return { category: "rules", summary: `${label}: removed ${shortAddress(String(d.user))}.` };
    case "lockup_period_set":
      return { category: "rules", summary: `${label}: set to ${String(d.period)} ledgers.` };
    case "max_balance_set":
      return { category: "rules", summary: `${label}: set to ${amt(d.max)}.` };
    case "supply_limit_set":
      return { category: "rules", summary: `${label}: set to ${amt(d.limit)}.` };
    case "time_transfer_limit_set":
      return { category: "rules", summary: `${label}: ${amt(d.limit_value)} per ${String(d.limit_duration)} ledgers.` };
    case "time_transfer_limit_removed":
      return { category: "rules", summary: `${label}: removed the ${String(d.limit_duration)}-ledger window.` };
    case "id_balance_preset":
    case "lockup_state_preset":
    case "preset_completed":
    case "supply_count_updated":
      return { category: "rules", summary: `${label}: ${name.replaceAll("_", " ")}.` };
    case "role_granted":
      return { category: "roles", summary: `Granted role "${String(t[0])}" to ${a(1)} on the ${source.replaceAll("_", " ")}.` };
    case "role_revoked":
      return { category: "roles", summary: `Revoked role "${String(t[0])}" from ${a(1)} on the ${source.replaceAll("_", " ")}.` };
    case "admin_transfer_initiated":
    case "admin_transfer_completed":
    case "admin_renounced":
    case "ownership_transfer":
    case "ownership_transfer_completed":
    case "ownership_renounced":
      return { category: "roles", summary: `${name.replaceAll("_", " ")} on the ${source.replaceAll("_", " ")}.` };
    case "token_bound":
      return { category: "setup", summary: `Bound the token to the ${source.replaceAll("_", " ")}.` };
    case "token_unbound":
      return { category: "setup", summary: `Unbound the token from the ${source.replaceAll("_", " ")}.` };
    case "compliance_set":
      return { category: "setup", summary: `Set the compliance contract to ${a(0)}.` };
    case "identity_verifier_set":
      return { category: "setup", summary: `Set the identity verifier to ${a(0)}.` };
    case "identity_registry_storage_set":
      return { category: "setup", summary: `Set the identity registry to ${a(0)}.` };
    case "claim_topics_and_issuers_set":
      return { category: "setup", summary: `Set the claim topics contract to ${a(0)}.` };
    case "token_onchain_id_updated":
      return { category: "setup", summary: `Set the token's on-chain ID to ${a(0)}.` };
    default:
      return { category: "other", summary: `${name.replaceAll("_", " ") || "event"} on the ${source.replaceAll("_", " ")}.` };
  }
}

function hookName(v: unknown): string {
  const h = Array.isArray(v) ? v[0] : v;
  return h === "Transferred" ? "transfers" : h === "Created" ? "mints" : h === "Destroyed" ? "burns" : String(h);
}

function countryOf(v: unknown): number | null {
  // { country: ["Individual", ["Residence", 840]], metadata }
  if (!isRecord(v)) return null;
  const c = v.country;
  if (Array.isArray(c) && Array.isArray(c[1]) && typeof c[1][1] === "number") return c[1][1];
  return null;
}

export interface LogFilter {
  categories?: EventCategory[];
  /** Matches wallets or contracts mentioned in the event. */
  party?: string;
  fromLedger?: number;
  toLedger?: number;
  text?: string;
}

export function filterLog(events: LogEvent[], f: LogFilter): LogEvent[] {
  const text = f.text?.trim().toLowerCase();
  return events.filter(
    (e) =>
      (!f.categories?.length || f.categories.includes(e.category)) &&
      (!f.party || e.parties.includes(f.party) || e.contract === f.party) &&
      (f.fromLedger === undefined || e.ledger >= f.fromLedger) &&
      (f.toLedger === undefined || e.ledger <= f.toLedger) &&
      (!text || e.summary.toLowerCase().includes(text) || e.name.includes(text)),
  );
}

const CSV_COLUMNS = ["ledger", "closed_at", "category", "event", "summary", "source", "contract", "parties", "tx_hash", "topics", "data"] as const;

function csvCell(v: string): string {
  // Quote everything; neutralise spreadsheet formulas.
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${s.replaceAll('"', '""')}"`;
}

/**
 * CSV of the events. `notes` (by transaction hash) adds a "note" column, for
 * reasons the user kept privately next to their own transactions.
 */
export function logToCsv(events: LogEvent[], notes?: Record<string, string>): string {
  const columns: string[] = [...CSV_COLUMNS, ...(notes ? ["note"] : [])];
  const rows = events.map((e) =>
    [
      String(e.ledger),
      e.closedAt,
      e.category,
      e.name,
      e.summary,
      e.source,
      e.contract,
      e.parties.join(" "),
      e.txHash,
      JSON.stringify(e.topics),
      JSON.stringify(e.data),
      ...(notes ? [notes[e.txHash] ?? ""] : []),
    ].map(csvCell).join(","),
  );
  return `${columns.join(",")}\r\n${rows.join("\r\n")}${rows.length ? "\r\n" : ""}`;
}

/** A saved log file, as written by `issuerdesk log-export`. */
export interface LogFile {
  version: 1;
  network: string;
  token: string;
  /** Every event from this ledger on is in the file. */
  completeFrom: number;
  /** Last ledger the export looked at. */
  throughLedger: number;
  exportedAt: string;
  events: LogEvent[];
}

/** Merges newly fetched events into a saved log, keeping order and removing duplicates. */
export function mergeLog(existing: LogEvent[], incoming: LogEvent[]): LogEvent[] {
  const byId = new Map(existing.map((e) => [e.id, e]));
  for (const e of incoming) byId.set(e.id, e);
  return [...byId.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
}
