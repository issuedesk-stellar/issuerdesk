#!/usr/bin/env node
import { Command } from "commander";

import { check } from "./commands/check.js";
import { demoSetup } from "./commands/demo-setup.js";
import { discover } from "./commands/discover.js";
import { logExport } from "./commands/log-export.js";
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
  .description("Extend the time to live of a token's contracts and code. Pays with ISSUERDESK_SECRET, the local deployer key, or a Friendbot-funded key (--fund-payer).")
  .argument("<token>", "token contract address (C...)")
  .option("-n, --network <name>", "testnet or local", "testnet")
  .option("--days <n>", "new time to live in days", (v) => Number(v), 14)
  .option("--extra <contracts...>", "more contracts to extend, such as investor identity contracts", [])
  .option("--fund-payer", "pay with a new key funded by Friendbot instead of a stored key", false)
  .action(async (token: string, opts: { network: string; days: number; extra: string[]; fundPayer: boolean }) => extendTtl({ ...opts, token }));

program
  .command("check")
  .description("Explain whether a transfer (or mint) would go through, rule by rule, then simulate it. Exits with 1 when refused.")
  .argument("<token>", "token contract address (C...)")
  .requiredOption("--to <wallet>", "recipient wallet")
  .requiredOption("--amount <amount>", "amount in tokens, e.g. 12.5")
  .option("--from <wallet>", "sender wallet (transfers)")
  .option("--mint", "check a mint instead of a transfer", false)
  .option("--operator <wallet>", "account that would mint (defaults to the token admin)")
  .option("-n, --network <name>", "testnet or local", "testnet")
  .option("--json", "print the full result as JSON", false)
  .action(async (token: string, opts: Omit<Parameters<typeof check>[0], "token">) => check({ ...opts, token }));

program
  .command("log-export")
  .description("Save a token's chain events to a JSON file, merging with what it already holds. Run it at least weekly: RPC keeps about 7 days of events.")
  .argument("<token>", "token contract address (C...)")
  .requiredOption("-o, --out <file>", "JSON file to write, e.g. deployments/testnet-log.json")
  .option("--csv <file>", "also write the whole log as CSV")
  .option("--from <ledger>", "first ledger for a new file (defaults to the oldest the RPC has)", (v) => Number(v))
  .option("-n, --network <name>", "testnet or local", "testnet")
  .action(async (token: string, opts: { out: string; csv?: string; from?: number; network: string }) => logExport({ ...opts, token }));

program.parseAsync().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
