import { formatAmount } from "../amounts.js";
import { shortAddress } from "../address.js";
import { LIMITS, MODULES, type ModuleKind } from "../kinds.js";
import { SECONDS_PER_LEDGER } from "../network.js";
import type { LockState, ModuleState, PartyState, TransferState } from "./state.js";

/**
 * Evaluates every rule a transfer or mint must pass, in the order the token
 * and compliance contracts run them (OpenZeppelin stellar-contracts v0.8.0):
 *
 *   paused → frozen wallets → unfrozen balance → sender identity →
 *   recipient identity → each module registered on the hook, in order.
 *
 * Every check is reported, not only the first failure, so the user sees
 * everything that needs fixing. The predicted result is the first failure,
 * because that is the error the contract raises. A module IssuerDesk does not
 * know is reported as unknown, never as passed.
 */

export type CheckStatus = "pass" | "fail" | "unknown" | "skipped";

export interface CheckItem {
  id: string;
  group: "token" | "sender" | "recipient" | "rule";
  label: string;
  status: CheckStatus;
  /** Contract error code raised when this check fails. */
  code?: number;
  detail: string;
  /** What would make the check pass, with the role it needs. */
  fix?: string;
  /** The module this check belongs to. */
  module?: string;
}

export type Prediction =
  | { result: "pass" }
  | { result: "fail"; code: number; check: CheckItem }
  /** A check IssuerDesk cannot evaluate comes before any failure. */
  | { result: "unknown"; check: CheckItem };

export interface CheckReport {
  operation: TransferState["operation"];
  checks: CheckItem[];
  prediction: Prediction;
}

const fmt = (v: string | bigint) => formatAmount(BigInt(v), 7);
const big = (v: string | null | undefined) => BigInt(v ?? "0");

export function evaluate(state: TransferState): CheckReport {
  const checks: CheckItem[] = [];
  const amount = BigInt(state.amount);
  const transfer = state.operation === "transfer";

  checks.push(
    state.paused
      ? {
          id: "paused",
          group: "token",
          label: "Token is not paused",
          status: "fail",
          code: 1000,
          detail: "The token is paused, so every transfer, mint and burn is refused.",
          fix: "Unpause the token (admin key) on the operations page.",
        }
      : { id: "paused", group: "token", label: "Token is not paused", status: "pass", detail: "The token is active." },
  );

  if (transfer && state.from) checks.push(frozenCheck("sender", state.from, true));
  checks.push(frozenCheck("recipient", state.to, transfer));

  if (transfer && state.from) {
    const free = big(state.from.balance) - big(state.from.frozenTokens);
    checks.push(
      free >= amount
        ? {
            id: "free-balance",
            group: "sender",
            label: "Sender has enough unfrozen tokens",
            status: "pass",
            detail: `${fmt(free)} unfrozen of ${fmt(state.from.balance)}.`,
          }
        : {
            id: "free-balance",
            group: "sender",
            label: "Sender has enough unfrozen tokens",
            status: "fail",
            code: 303,
            detail:
              big(state.from.frozenTokens) > 0n
                ? `Only ${fmt(free < 0n ? 0n : free)} of ${fmt(state.from.balance)} is unfrozen (${fmt(state.from.frozenTokens)} frozen); the transfer needs ${fmt(amount)}.`
                : `The sender holds ${fmt(state.from.balance)}; the transfer needs ${fmt(amount)}.`,
            fix:
              big(state.from.frozenTokens) > 0n && big(state.from.balance) >= amount
                ? "Unfreeze part of the sender's tokens (manager role), or send less."
                : "Send at most the unfrozen balance.",
          },
    );
  }

  if (transfer && state.from) checks.push(...identityChecks("sender", state.from, state));
  checks.push(...identityChecks("recipient", state.to, state));

  for (const m of state.modules) checks.push(moduleCheck(m, state, amount));

  return { operation: state.operation, checks, prediction: predict(checks) };
}

function predict(checks: CheckItem[]): Prediction {
  for (const c of checks) {
    if (c.status === "fail") return { result: "fail", code: c.code!, check: c };
    if (c.status === "unknown") return { result: "unknown", check: c };
  }
  return { result: "pass" };
}

function frozenCheck(role: "sender" | "recipient", p: PartyState, transfer: boolean): CheckItem {
  const label = `${role === "sender" ? "Sender" : "Recipient"} wallet is not frozen`;
  return p.addressFrozen
    ? {
        id: `${role}-frozen`,
        group: role,
        label,
        status: "fail",
        code: 302,
        detail: `${shortAddress(p.address)} is frozen.`,
        fix: `Unfreeze the wallet on the operations page (manager role)${transfer ? ", or use a forced transfer" : ""}.`,
      }
    : { id: `${role}-frozen`, group: role, label, status: "pass", detail: `${shortAddress(p.address)} is not frozen.` };
}

function identityChecks(role: "sender" | "recipient", p: PartyState, s: TransferState): CheckItem[] {
  const who = role === "sender" ? "Sender" : "Recipient";
  if (!p.identity) {
    return [
      {
        id: `${role}-identity`,
        group: role,
        label: `${who} is registered`,
        status: "fail",
        code: 321,
        detail: `${shortAddress(p.address)} is not in the identity registry.`,
        fix: "Onboard this wallet on the investors page (manager role on the identity registry).",
      },
    ];
  }
  const out: CheckItem[] = [
    {
      id: `${role}-identity`,
      group: role,
      label: `${who} is registered`,
      status: "pass",
      detail: `Identity ${shortAddress(p.identity)}${p.countries.length ? `, country ${p.countries.join(", ")}` : ""}.`,
    },
  ];
  for (const { topic, issuers } of s.requiredTopics) {
    const id = `${role}-proof-${topic}`;
    const label = `${who} holds a valid proof for topic ${topic}`;
    if (issuers.length === 0) {
      out.push({
        id,
        group: role,
        label,
        status: "skipped",
        detail: `Topic ${topic} has no trusted issuer, so the contract does not require it.`,
      });
      continue;
    }
    const trusted = p.claims.filter((c) => c.topic === topic && issuers.includes(c.issuer));
    const valid = trusted.find((c) => c.validation.ok);
    if (valid) {
      out.push({
        id,
        group: role,
        label,
        status: "pass",
        detail: `Signed by ${shortAddress(valid.issuer)}${valid.validUntil ? `, valid until ${isoDate(valid.validUntil)}` : ""}.`,
      });
      continue;
    }
    const untrusted = p.claims.find((c) => c.topic === topic && !issuers.includes(c.issuer));
    const claim = trusted[0];
    let detail: string;
    let fix: string;
    if (!claim && untrusted) {
      detail = `The only proof for topic ${topic} is from ${shortAddress(untrusted.issuer)}, which this token does not trust.`;
      fix = "Get a proof from a trusted issuer, or trust that issuer for this topic (manager role on claim topics).";
    } else if (!claim) {
      detail = `No proof for topic ${topic} is attached to identity ${shortAddress(p.identity)}.`;
      fix = "Sign a proof with the issuer key and attach it on the investors page (identity owner).";
    } else if (claim.validUntil !== null && claim.validUntil <= s.ledger.timestamp) {
      detail = `The proof expired on ${isoDate(claim.validUntil)}.`;
      fix = "Sign a new proof with a later expiry and attach it (issuer key, then identity owner).";
    } else if (claim.keyAllowed === false) {
      detail = "The key that signed the proof is no longer allowed by the claim issuer for this topic.";
      fix = "Allow the key again on the claim issuer (owner), or sign a new proof with an allowed key.";
    } else {
      detail = `The claim issuer rejected the proof${claim.validation.code ? ` (error ${claim.validation.code})` : ""}: it may be revoked or the signature may not match.`;
      fix = "Sign and attach a new proof for this identity.";
    }
    out.push({ id, group: role, label, status: "fail", code: 304, detail, fix });
  }
  return out;
}

function moduleCheck(m: ModuleState, s: TransferState, amount: bigint): CheckItem {
  const known = m.kind in MODULES ? (m.kind as ModuleKind) : null;
  const base = { id: `module-${m.address}`, group: "rule" as const, module: m.address };
  if (!known) {
    return {
      ...base,
      label: `Unknown rule ${m.name ? `"${m.name}"` : shortAddress(m.address)}`,
      status: "unknown",
      detail: "IssuerDesk cannot evaluate this module. The network simulation below gives the real answer.",
    };
  }
  const info = MODULES[known];
  const label = info.label;
  const fail = (code: number, detail: string, fix?: string): CheckItem => ({
    ...base,
    label,
    status: "fail",
    code,
    detail,
    ...(fix ? { fix } : {}),
  });
  const pass = (detail: string): CheckItem => ({ ...base, label, status: "pass", detail });
  const transfer = s.operation === "transfer";

  // Hooks that do nothing (supply limit on transfers, time limits on mints) never check the binding.
  const acts = transfer ? known !== "supply_limit" : known !== "time_transfers_limits";
  const unregistered = !s.to.identity || (transfer && s.from && !s.from.identity);
  if (unregistered && info.needsIdentityRegistry && acts) {
    return {
      ...base,
      label,
      status: "skipped",
      detail: "Not evaluated: this rule reads identity data, and a wallet in this operation is not registered.",
    };
  }

  if (info.needsComplianceAddress && acts && !m.complianceBound) {
    return fail(
      398,
      "The module is not bound to this token's compliance contract, so its hook refuses the call.",
      "Call set_compliance_address on the module (module admin).",
    );
  }

  switch (known) {
    case "country_allow":
    case "country_restrict": {
      if (!m.irsSet) {
        return fail(396, "The module has no identity registry for this token, so it cannot read countries.", "Connect the module to the identity registry (manager role).");
      }
      const listings = "countries" in m.details ? m.details.countries : [];
      const listed = listings.filter((c) => c.listed).map((c) => c.country);
      if (known === "country_allow") {
        if (listed.length) return pass(`Recipient country ${listed.join(", ")} is allowed.`);
        return fail(
          386,
          s.to.countries.length
            ? `Recipient country ${s.to.countries.join(", ")} is not on the allow list.`
            : "The recipient has no country in the registry.",
          s.to.countries.length
            ? `Allow country ${s.to.countries[0]} on the rules page (manager role on the module).`
            : "Add a country to the recipient's registry entry (manager role on the identity registry).",
        );
      }
      if (!listed.length) return pass(s.to.countries.length ? `Recipient country ${s.to.countries.join(", ")} is not restricted.` : "The recipient has no country to restrict.");
      return fail(
        387,
        `Recipient country ${listed.join(", ")} is restricted.`,
        `Remove country ${listed[0]} from the restrictions on the rules page (manager role on the module), if your policy allows it.`,
      );
    }
    case "transfer_allow": {
      if (!transfer) return pass("Applies to transfers only.");
      const d = m.details as { fromAllowed: boolean | null; toAllowed: boolean };
      if (d.fromAllowed || d.toAllowed) return pass(`${d.fromAllowed ? "The sender" : "The recipient"} is on the transfer allowlist.`);
      return fail(388, "Neither the sender nor the recipient is on the transfer allowlist.", "Add one of them to the allowlist on the rules page (manager role on the module).");
    }
    case "initial_lockup_period": {
      const d = m.details as { period: number; fromLocks: LockState | null; toLocks: LockState };
      if (!transfer) {
        const active = d.toLocks.locks.filter((l) => l.releaseLedger > s.ledger.sequence).length;
        if (d.period > 0 && amount > 0n && active >= LIMITS.maxLocksPerWallet) {
          return fail(389, `The recipient already has ${active} active lock-up entries, the maximum.`, "Wait until older locks expire.");
        }
        return pass(d.period > 0 ? `The minted tokens will be locked for ${d.period} ledgers (about ${duration(d.period)}).` : "Lock-up period is 0.");
      }
      const locks = d.fromLocks ?? { totalLocked: "0", locks: [] };
      const balance = big(s.from?.balance);
      let free = balance - big(locks.totalLocked);
      if (free < 0n) free = 0n;
      if (amount <= free) return pass(`${fmt(free)} of the sender's tokens are not locked.`);
      const need = amount - free;
      const expired = locks.locks.filter((l) => l.releaseLedger <= s.ledger.sequence).reduce((t, l) => t + big(l.amount), 0n);
      if (expired >= need) return pass(`Locked tokens covering ${fmt(need)} have been released.`);
      const pending = [...locks.locks].filter((l) => l.releaseLedger > s.ledger.sequence).sort((a, b) => a.releaseLedger - b.releaseLedger);
      let acc = expired;
      let at: number | null = null;
      for (const l of pending) {
        acc += big(l.amount);
        if (acc >= need) {
          at = l.releaseLedger;
          break;
        }
      }
      const unlocked = free + expired;
      return fail(
        399,
        `Only ${fmt(unlocked)} of the sender's tokens are out of lock-up; the transfer needs ${fmt(amount)}.`,
        at !== null
          ? `Wait until ledger ${at} (about ${duration(at - s.ledger.sequence)}), or send at most ${fmt(unlocked)}.`
          : `Send at most ${fmt(unlocked)}.`,
      );
    }
    case "max_balance": {
      if (!m.irsSet) return fail(396, "The module has no identity registry for this token.", "Connect the module to the identity registry (manager role).");
      const d = m.details as { max: string; fromIdentityBalance: string | null; toIdentityBalance: string | null };
      const max = big(d.max);
      if (transfer) {
        if (s.from?.identity && s.from.identity === s.to.identity) return pass("Sender and recipient share an identity; the limit does not apply.");
        if (big(d.fromIdentityBalance) - amount < 0n) {
          return fail(
            392,
            `The module records ${fmt(big(d.fromIdentityBalance))} for the sender's identity, less than the amount. It was probably added after tokens were issued without loading existing balances.`,
            "Load existing balances into the module with preset_id_balance (manager role).",
          );
        }
      }
      const next = big(d.toIdentityBalance) + amount;
      if (next > max) {
        const room = max - big(d.toIdentityBalance);
        return fail(
          393,
          `The recipient's identity would hold ${fmt(next)}, above the maximum of ${fmt(max)}.`,
          room > 0n ? `${transfer ? "Send" : "Mint"} at most ${fmt(room)}, or raise the maximum (manager role).` : "Raise the maximum on the rules page (manager role).",
        );
      }
      return pass(`The recipient's identity would hold ${fmt(next)} of at most ${fmt(max)}.`);
    }
    case "supply_limit": {
      if (transfer) return pass("Applies to mints only.");
      const d = m.details as { limit: string; count: string };
      const next = big(d.count) + amount;
      if (next > big(d.limit)) {
        const room = big(d.limit) - big(d.count);
        return fail(394, `Supply would reach ${fmt(next)}, above the limit of ${fmt(d.limit)}.`, room > 0n ? `Mint at most ${fmt(room)}, or raise the limit (manager role).` : "Raise the supply limit (manager role).");
      }
      return pass(`Supply would be ${fmt(next)} of at most ${fmt(d.limit)}.`);
    }
    case "time_transfers_limits": {
      if (!transfer) return pass("Applies to transfers only.");
      const d = m.details as { limits: { duration: number; value: string; counter: { value: string; deadline: number } | null }[] };
      if (!d.limits.length) return pass("No time-window limits are set.");
      if (!m.irsSet) return fail(396, "The module has no identity registry for this token.", "Connect the module to the identity registry (manager role).");
      for (const l of d.limits) {
        const used = l.counter && l.counter.deadline > s.ledger.sequence ? big(l.counter.value) : 0n;
        if (used + amount > big(l.value)) {
          const room = big(l.value) - used;
          const reset = l.counter && l.counter.deadline > s.ledger.sequence ? l.counter.deadline : null;
          return fail(
            383,
            `The sender's identity has sent ${fmt(used)} in the current ${duration(l.duration)} window; the limit is ${fmt(l.value)}.`,
            `${room > 0n ? `Send at most ${fmt(room)}` : "Send nothing more"}${reset ? `, or wait until ledger ${reset} (about ${duration(reset - s.ledger.sequence)})` : ""}.`,
          );
        }
      }
      return pass(`Within ${d.limits.length === 1 ? "the time-window limit" : `all ${d.limits.length} time-window limits`}.`);
    }
  }
}

function isoDate(seconds: number): string {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

/** A ledger count as rough wall-clock time. */
export function duration(ledgers: number): string {
  const s = Math.max(0, ledgers) * SECONDS_PER_LEDGER;
  if (s < 120) return `${s} seconds`;
  if (s < 7200) return `${Math.round(s / 60)} minutes`;
  if (s < 172_800) return `${Math.round(s / 3600)} hours`;
  return `${Math.round(s / 86_400)} days`;
}
