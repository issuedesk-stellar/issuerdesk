import type { LogEvent } from "@issuerdesk/sdk";

export interface KnownInvestor {
  wallet: string;
  identity: string;
  /** Ledger of the latest registry event for this wallet. */
  since: number;
  /** Wallet this one was recovered from, if any. */
  recoveredFrom?: string;
}

/**
 * Wallets currently registered for the token, rebuilt from registry events
 * (identity stored, removed, recovered). Only as complete as the log.
 */
export function investorsFromLog(events: LogEvent[]): KnownInvestor[] {
  const current = new Map<string, KnownInvestor>();
  for (const e of [...events].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (e.source !== "identity_registry") continue;
    const [a, b] = e.topics as [string, string];
    if (e.name === "identity_stored") current.set(a, { wallet: a, identity: b, since: e.ledger });
    else if (e.name === "identity_unstored") current.delete(a);
    else if (e.name === "identity_recovered") {
      const old = current.get(a);
      current.delete(a);
      current.set(b, { wallet: b, identity: old?.identity ?? "", since: e.ledger, recoveredFrom: a });
    }
  }
  return [...current.values()];
}
