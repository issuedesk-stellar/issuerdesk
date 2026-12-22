#!/usr/bin/env node
import { Command } from "commander";

import { demoSetup } from "./commands/demo-setup.js";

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

program.parseAsync().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
