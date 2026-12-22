import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { RpcChain, discoverToken, fetchLog, logToCsv, mergeLog, networkByName, type LogFile } from "@issuerdesk/sdk";

import { log, toJson, warn } from "../output.js";

/**
 * Saves a token's chain events to a JSON file (and optionally CSV), merging
 * with what the file already holds. RPC keeps events for about 7 days, so a
 * scheduled run keeps the file complete from the token's first ledger.
 */
export async function logExport(opts: { network: string; token: string; out: string; csv?: string; from?: number }): Promise<void> {
  const network = networkByName(opts.network);
  const chain = new RpcChain(network);
  const outPath = resolve(opts.out);
  const existing: LogFile | null = existsSync(outPath) ? JSON.parse(readFileSync(outPath, "utf8")) : null;
  if (existing && existing.token !== opts.token) throw new Error(`${opts.out} holds the log of ${existing.token}, not ${opts.token}.`);

  const d = await discoverToken(chain, opts.token);
  if (!d.token) throw new Error(`No regulated token found at ${opts.token}.`);

  // Re-read a few ledgers before the last export so nothing at the boundary is missed.
  const start = existing ? Math.max(existing.throughLedger - 10, 1) : (opts.from ?? 1);
  const fetched = await fetchLog(chain, d, { startLedger: start, maxPages: 500 });
  if (fetched.truncated) warn("Stopped after 500 pages; run again to continue.");

  let completeFrom: number;
  if (!existing) {
    completeFrom = fetched.completeFrom;
  } else if (fetched.completeFrom <= existing.throughLedger + 1) {
    completeFrom = existing.completeFrom;
  } else {
    // The network no longer has events between the last export and now.
    warn(`Events between ledger ${existing.throughLedger + 1} and ${fetched.completeFrom - 1} are no longer available; the log is complete only from ${fetched.completeFrom}.`);
    completeFrom = fetched.completeFrom;
  }

  const file: LogFile = {
    version: 1,
    network: network.name,
    token: opts.token,
    completeFrom,
    throughLedger: fetched.latestLedger,
    exportedAt: new Date().toISOString(),
    events: mergeLog(existing?.events ?? [], fetched.events),
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, toJson(file));
  log(`${file.events.length} events (complete from ledger ${completeFrom} through ${file.throughLedger}) written to ${opts.out}`);
  if (opts.csv) {
    writeFileSync(resolve(opts.csv), logToCsv(file.events));
    log(`CSV written to ${opts.csv}`);
  }
}
