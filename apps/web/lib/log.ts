"use client";

import { fetchLog, mergeLog, type LogEvent, type TokenDiscovery } from "@issuerdesk/sdk";

import { chain, demoLog } from "./config";
import { useAsync } from "./use-async";

export interface TokenLog {
  events: LogEvent[];
  /** Every event from this ledger on is included. */
  completeFrom: number;
  latestLedger: number;
  /** True when the saved export was used for older events. */
  fromSavedExport: boolean;
  truncated: boolean;
}

/**
 * The token's events: the saved export (for the demo token) joined with what
 * the RPC still holds. The result says from which ledger it is complete.
 */
export function useTokenLog(d: TokenDiscovery | undefined) {
  return useAsync(async (): Promise<TokenLog | null> => {
    if (!d?.token) return null;
    const saved = demoLog && demoLog.token === d.token.address ? demoLog : null;
    const live = await fetchLog(chain(), d, saved ? { startLedger: Math.max(saved.throughLedger - 10, 1) } : {});
    if (!saved) return { events: live.events, completeFrom: live.completeFrom, latestLedger: live.latestLedger, fromSavedExport: false, truncated: live.truncated };
    const continuous = live.completeFrom <= saved.throughLedger + 1;
    return {
      events: mergeLog(saved.events, live.events),
      completeFrom: continuous ? saved.completeFrom : live.completeFrom,
      latestLedger: live.latestLedger,
      fromSavedExport: true,
      truncated: live.truncated,
    };
  }, [d]);
}
