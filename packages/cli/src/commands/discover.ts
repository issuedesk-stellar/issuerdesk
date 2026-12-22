import { RpcChain, discoverToken, hasErrors, networkByName } from "@issuerdesk/sdk";

import { log, toJson } from "../output.js";

const MARK = { error: "✗", warning: "!", info: "i" } as const;

/** Finds every contract a token links to and reports wiring problems. Exits 1 when there are errors. */
export async function discover(opts: { network: string; token: string; json: boolean }): Promise<void> {
  const chain = new RpcChain(networkByName(opts.network));
  const d = await discoverToken(chain, opts.token);
  if (opts.json) {
    log(toJson(d).trimEnd());
  } else {
    if (d.token) {
      log(`${d.token.name} (${d.token.symbol})  ${d.token.address}`);
      log(`  compliance           ${d.compliance ?? "not set"}`);
      log(`  identity verifier    ${d.identityVerifier ?? "not set"}`);
      log(`  identity registry    ${d.identityRegistry ?? "not set"}`);
      log(`  claim topics         ${d.claimTopicsAndIssuers ?? "not set"}`);
      for (const t of d.topics) log(`    topic ${t.topic}: ${t.issuers.join(", ") || "no trusted issuer"}`);
      log("  rule modules");
      for (const m of d.modules) log(`    ${m.kind ?? `unknown (${m.name ?? "no name"})`}  ${m.address}  [${m.hooks.join(", ")}]`);
    }
    log(d.findings.length ? "\nFindings" : "\nNo problems found.");
    for (const f of d.findings) {
      log(`  ${MARK[f.severity]} ${f.title}  (${f.contract})`);
      log(`    ${f.detail}`);
      if (f.fix) log(`    Fix: ${f.fix}`);
    }
  }
  if (hasErrors(d)) process.exitCode = 1;
}
