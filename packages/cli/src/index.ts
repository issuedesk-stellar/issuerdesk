#!/usr/bin/env node
import { Command } from "commander";

import { demoSetup } from "./commands/demo-setup.js";
import { discover } from "./commands/discover.js";
import { extendTtl } from "./commands/extend-ttl.js";

const program = new Command();
program
  .name("issuerdesk")
  .description("IssuerDesk command line: deploy and inspect SEP-57 regulated tokens on Stellar testnet (unaudited).");

program
  .command("demo-setup")
  .description("Deploy the demo token with three made-up investors and run the main flow. Writes deployments/<network>.json.")
  .option("-n, --network <name>", "testnet or local", "testnet")
  .option("--fresh", "start a new deployment instead of resuming the saved one", false)
  .action(async (opts: { network: string; fresh: boolean }) => demoSetup(opts));

program
  .command("discover")
  .description("Find every contract a token links to and check the wiring. Exits with 1 when something is broken.")
  .argument("<token>", "token contract address (C...)")
  .option("-n, --network <name>", "testnet or local", "testnet")
  .option("--json", "print the full result as JSON", false)
  .action(async (token: string, opts: { network: string; json: boolean }) => discover({ ...opts, token }));

program
  .command("extend-ttl")
  .description("Extend the time to live of a token's contracts and code. Pays with ISSUERDESK_SECRET or the local deployer key.")
  .argument("<token>", "token contract address (C...)")
  .option("-n, --network <name>", "testnet or local", "testnet")
  .option("--days <n>", "new time to live in days", (v) => Number(v), 14)
  .option("--extra <contracts...>", "more contracts to extend, such as investor identity contracts", [])
  .action(async (token: string, opts: { network: string; days: number; extra: string[] }) => extendTtl({ ...opts, token }));

program.parseAsync().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
