import { RpcChain, checkTransfer, networkByName, parseAmount } from "@issuerdesk/sdk";

import { log, toJson } from "../output.js";

const MARK = { pass: "✓", fail: "✗", unknown: "?", skipped: "-" } as const;

/** Explains whether a transfer or mint would go through, then simulates it. Exits 1 when it would be refused. */
export async function check(opts: {
  network: string;
  token: string;
  from?: string;
  to: string;
  amount: string;
  mint: boolean;
  operator?: string;
  json: boolean;
}): Promise<void> {
  const chain = new RpcChain(networkByName(opts.network));
  const operation = opts.mint ? "mint" : "transfer";
  if (operation === "transfer" && !opts.from) throw new Error("A transfer needs --from.");
  const result = await checkTransfer(chain, {
    operation,
    token: opts.token,
    ...(opts.from ? { from: opts.from } : {}),
    to: opts.to,
    amount: parseAmount(opts.amount),
    ...(opts.operator ? { operator: opts.operator } : {}),
  });
  if (opts.json) {
    log(toJson(result).trimEnd());
  } else {
    log(`${operation === "mint" ? "Mint" : "Transfer"} of ${opts.amount}${opts.from ? ` from ${opts.from}` : ""} to ${opts.to}\n`);
    for (const c of result.report.checks) {
      log(`  ${MARK[c.status]} ${c.label}${c.code ? ` (error ${c.code})` : ""}`);
      log(`      ${c.detail}`);
      if (c.status === "fail" && c.fix) log(`      Fix: ${c.fix}`);
    }
    log(`\nNetwork simulation: ${result.simulation.ok ? "accepted" : "refused"}. ${result.simulation.message}`);
    if (result.agreement === "disagree") {
      log("The simulation disagrees with the explanation above. The simulation is the real answer; the explanation may be incomplete.");
    } else if (result.agreement === "undecided") {
      log("An unknown rule module is registered, so only the simulation can decide.");
    }
    log(result.allowed ? "\nResult: would go through." : "\nResult: would be refused.");
  }
  if (!result.allowed) process.exitCode = 1;
}
