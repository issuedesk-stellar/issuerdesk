// Copies the demo deployment record and its saved event log into the app,
// so the demo token is shown from the same files the deploy script and the
// log-export job write. Runs before `next dev` and `next build`.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const network = process.env.NEXT_PUBLIC_ISSUERDESK_NETWORK ?? "testnet";
const read = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null);

const deployment = read(join(root, "deployments", `${network}.json`));
const log = read(join(root, "deployments", `${network}-log.json`));
const out = join(here, "../lib/generated/demo.json");

// Contract code for the deployment wizard, served as static files.
const wasmSrc = join(root, "packages/sdk/wasm");
const wasmOut = join(here, "../public/wasm");
mkdirSync(wasmOut, { recursive: true });
for (const f of readdirSync(wasmSrc)) if (f.endsWith(".wasm")) copyFileSync(join(wasmSrc, f), join(wasmOut, f));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(
  out,
  `${JSON.stringify(
    {
      network,
      deployment: deployment && {
        token: deployment.token,
        deployer: deployment.deployer,
        deployLedger: deployment.deployLedger,
        deployedAt: deployment.deployedAt,
        contracts: deployment.contracts,
        demoInvestors: deployment.demoInvestors,
        mainFlow: deployment.mainFlow,
      },
      log,
    },
    null,
    2,
  )}\n`,
);
console.log(`demo data for ${network}: ${deployment ? deployment.token.address : "none"}, ${log ? log.events.length : 0} saved events`);
