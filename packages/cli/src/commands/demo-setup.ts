import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import {
  RpcChain,
  WASM,
  buildDeployPlan,
  errorInfo,
  explorerLink,
  issuerKeyFromSeed,
  keypairSigner,
  moduleCalls,
  networkByName,
  newDeploymentId,
  onboardingSteps,
  parseAmount,
  registryCalls,
  runPlan,
  sc,
  signClaim,
  toHex,
  toOperation,
  tokenCalls,
  type Call,
  type DeployConfig,
  type PlannedStep,
  type Signer,
} from "@issuerdesk/sdk";

import { openKeyStore } from "../keys.js";
import { log, repoRoot, toJson } from "../output.js";
import { nodeWasm } from "../wasm.js";

const YEAR = 365n * 86_400n;
/** About two minutes, so the scripted flow can wait it out. */
const DEMO_LOCKUP_LEDGERS = 24;

interface DemoInvestor {
  key: string;
  label: string;
  country: number;
  countryName: string;
}

/** Made-up investors. No real people; the labels say so. */
const INVESTORS: DemoInvestor[] = [
  { key: "investor-a", label: "Demo investor A (made-up data)", country: 840, countryName: "United States" },
  { key: "investor-b", label: "Demo investor B (made-up data)", country: 276, countryName: "Germany" },
  { key: "investor-c", label: "Demo investor C (made-up data)", country: 76, countryName: "Brazil" },
];

interface FlowRecord {
  step: string;
  hash?: string;
  result?: string;
}

interface DemoProgress {
  config: DeployConfig;
  /** Unix seconds used for every demo proof, so re-runs sign identical proofs. */
  claimTime?: number;
  /** Investors whose onboarding finished; later steps (recovery) change their registration. */
  onboarded?: Record<string, string>;
  transactions: Record<string, string>;
  flow: Record<string, FlowRecord>;
}

export async function demoSetup(opts: { network: string; fresh: boolean }): Promise<void> {
  const network = networkByName(opts.network);
  const chain = new RpcChain(network);
  const root = repoRoot();
  const keys = openKeyStore(root, network.name);
  const progressPath = join(root, ".issuerdesk", network.name, "demo-progress.json");

  const deployer = keys.get("deployer");
  const signer = keypairSigner(deployer);
  const issuerSeed = keys.get("issuer").rawSecretKey();
  const issuerKey = issuerKeyFromSeed(new Uint8Array(issuerSeed));
  const wallets = Object.fromEntries(INVESTORS.map((i) => [i.key, keys.get(i.key)]));
  const recoveredB = keys.get("investor-b-new-wallet");

  log(`Network: ${network.name} (${network.rpcUrl})`);
  log(`Deployer: ${deployer.publicKey()}  (keys in ${keys.path})`);
  await ensureFunded(chain, deployer.publicKey());
  await ensureFunded(chain, wallets["investor-a"]!.publicKey());

  let progress: DemoProgress;
  if (!opts.fresh && existsSync(progressPath)) {
    progress = JSON.parse(readFileSync(progressPath, "utf8"));
    log(`Resuming deployment ${progress.config.deploymentId}`);
  } else {
    progress = {
      config: {
        version: 1,
        deploymentId: newDeploymentId(),
        network: network.name,
        deployer: deployer.publicKey(),
        manager: deployer.publicKey(),
        token: { name: "IssuerDesk Demo Property Fund", symbol: "DEMO" },
        topics: [1],
        issuer: { mode: "deploy", signingPublicKey: toHex(issuerKey.publicKey) },
        modules: [
          { kind: "country_allow", countries: [840, 276] },
          { kind: "country_restrict", countries: [408] },
          { kind: "transfer_allow", users: [wallets["investor-a"]!.publicKey()] },
          { kind: "initial_lockup_period", ledgers: DEMO_LOCKUP_LEDGERS },
          { kind: "max_balance", max: parseAmount("50000").toString() },
          { kind: "supply_limit", limit: parseAmount("1000000").toString() },
          { kind: "time_transfers_limits", limits: [{ duration: 17_280, value: parseAmount("10000").toString() }] },
        ],
      },
      transactions: {},
      flow: {},
    };
  }
  const save = () => {
    mkdirSync(dirname(progressPath), { recursive: true });
    writeFileSync(progressPath, toJson(progress), { mode: 0o600 });
  };
  save();

  const run = async (label: string, steps: PlannedStep[], who: Signer = signer) => {
    log(`\n${label}`);
    await runPlan(chain, who, steps, {
      wasm: nodeWasm,
      onEvent: (e) => {
        if (e.type === "skip") log(`  ✓ ${e.step.title} (already done)`);
        if (e.type === "done") {
          progress.transactions[e.step.key] = e.tx.hash;
          save();
          log(`  ✓ ${e.step.title}  ${e.tx.hash}`);
        }
        if (e.type === "fail") log(`  ✗ ${e.step.title}: ${e.error.message}`);
      },
    });
  };

  // 1. Deploy and wire the whole stack.
  const plan = buildDeployPlan(progress.config);
  const a = plan.addresses;
  await run(`Deploying ${plan.steps.length} steps`, plan.steps);

  // 2. Onboard three made-up investors (identity, signed proof, registry entry).
  progress.claimTime ??= Math.floor(Date.now() / 1000);
  progress.onboarded ??= {};
  save();
  const now = BigInt(progress.claimTime);
  const identities: Record<string, string> = progress.onboarded;
  for (const inv of INVESTORS) {
    if (identities[inv.key]) {
      log(`\nOnboarding ${inv.label}: already done`);
      continue;
    }
    const wallet = wallets[inv.key]!.publicKey();
    const draft = onboardingSteps({
      networkPassphrase: network.networkPassphrase,
      token: a.token,
      identityRegistry: a.identityRegistry,
      operator: deployer.publicKey(),
      wallet,
      identityOwner: deployer.publicKey(),
      countries: [{ party: "Individual", type: "Residence", code: inv.country }],
      claims: [],
    });
    const claim = signClaim({
      key: issuerKey,
      networkPassphrase: network.networkPassphrase,
      claimIssuer: a.claimIssuer,
      identity: draft.identity,
      topic: 1,
      createdAt: now - 60n,
      validUntil: now + YEAR,
    });
    const { identity, steps } = onboardingSteps({
      networkPassphrase: network.networkPassphrase,
      token: a.token,
      identityRegistry: a.identityRegistry,
      operator: deployer.publicKey(),
      wallet,
      identityOwner: deployer.publicKey(),
      countries: [{ party: "Individual", type: "Residence", code: inv.country }],
      claims: [claim],
    });
    await run(`Onboarding ${inv.label}`, steps);
    identities[inv.key] = identity;
    save();
  }

  // 3. The main user flow, each step recorded once.
  const A = wallets["investor-a"]!.publicKey();
  const B = wallets["investor-b"]!.publicKey();
  const C = wallets["investor-c"]!.publicKey();
  const B2 = recoveredB.publicKey();
  const op = deployer.publicKey();

  const once = async (id: string, step: string, call: Call, who: Signer = signer) => {
    if (progress.flow[id]?.hash) {
      log(`  ✓ ${step} (already done)`);
      return;
    }
    const tx = await chain.submit(who, toOperation(call));
    progress.flow[id] = { step, hash: tx.hash };
    save();
    log(`  ✓ ${step}  ${tx.hash}`);
  };

  log("\nMain flow");
  await once("mint-a", "Mint 1,000 DEMO to demo investor A", tokenCalls.mint(a.token, A, parseAmount("1000"), op));
  await once("mint-b", "Mint 500 DEMO to demo investor B", tokenCalls.mint(a.token, B, parseAmount("500"), op));

  const lockupEnds = (await chain.latestLedger()) + DEMO_LOCKUP_LEDGERS + 1;
  if (!progress.flow["transfer-ok"]) {
    log(`  … waiting for the ${DEMO_LOCKUP_LEDGERS}-ledger lock-up to pass`);
    while ((await chain.latestLedger()) < lockupEnds) await new Promise((r) => setTimeout(r, 5000));
  }

  const aliceSigner = keypairSigner(wallets["investor-a"]!);
  if (!progress.flow["transfer-refused"]) {
    const sim = await chain.simulate(A, toOperation(tokenCalls.transfer(a.token, A, C, parseAmount("100"))));
    if (sim.ok) throw new Error("Expected the transfer to Brazil to be refused before the fix.");
    const info = errorInfo(sim.code ?? 0);
    progress.flow["transfer-refused"] = {
      step: "Transfer 100 DEMO from A to C (Brazil) is refused before signing",
      result: `refused: ${info.name} (${info.code}) - ${info.meaning}`,
    };
    save();
    log(`  ✓ Refused as expected: ${info.name} (${info.code})`);
  }
  await once(
    "fix-country",
    "Fix the cause: allow country 76 (Brazil)",
    moduleCalls.addAllowedCountry(a.modules.country_allow!, a.token, 76, op),
  );
  await once(
    "transfer-ok",
    "Transfer 100 DEMO from A to C succeeds",
    tokenCalls.transfer(a.token, A, C, parseAmount("100")),
    aliceSigner,
  );
  await once("partial-freeze-c", "Freeze 20 DEMO of demo investor C", tokenCalls.freezePartial(a.token, C, parseAmount("20"), op));
  await once("freeze-b", "Freeze demo investor B's wallet", tokenCalls.setAddressFrozen(a.token, B, true, op));
  await once("recover-identity-b", "Move B's identity to a new wallet", registryCalls.recoverIdentity(a.identityRegistry, B, B2, op));
  await once("recover-balance-b", "Recover B's 500 DEMO to the new wallet", tokenCalls.recoverBalance(a.token, B, B2, op));

  // 4. Record everything.
  const supply = await chain.read<bigint>(a.token, "total_supply");
  const balanceOf = async (w: string) => (await chain.read<bigint>(a.token, "balance", [sc.address(w)])).toString();
  const firstHash = progress.transactions["deploy:claim_topics_and_issuers"];
  const firstTx = firstHash ? await chain.server.getTransaction(firstHash) : null;
  const deployLedger = firstTx && firstTx.status === "SUCCESS" ? firstTx.ledger : null;
  const record = {
    network: network.name,
    rpcUrl: network.rpcUrl,
    networkPassphrase: network.networkPassphrase,
    status: "testnet, unaudited",
    generatedBy: "scripts/deploy-testnet.sh (packages/cli demo-setup)",
    deployedAt: new Date().toISOString(),
    deploymentId: progress.config.deploymentId,
    /** Ledger of the first contract deployment: the token's events start here. */
    deployLedger,
    deployer: deployer.publicKey(),
    token: { address: a.token, name: progress.config.token.name, symbol: progress.config.token.symbol, decimals: 7 },
    contracts: {
      token: a.token,
      claimTopicsAndIssuers: a.claimTopicsAndIssuers,
      claimIssuer: a.claimIssuer,
      identityRegistry: a.identityRegistry,
      identityVerifier: a.identityVerifier,
      compliance: a.compliance,
      modules: a.modules,
    },
    wasm: Object.fromEntries(Object.entries(WASM).map(([k, v]) => [k, v.sha256])),
    config: progress.config,
    issuerPublicKey: toHex(issuerKey.publicKey),
    demoInvestors: [
      ...INVESTORS.map((inv) => ({
        label: inv.label,
        wallet: wallets[inv.key]!.publicKey(),
        identity: identities[inv.key],
        country: inv.country,
        countryName: inv.countryName,
      })),
      {
        label: "Demo investor B, recovered wallet (made-up data)",
        wallet: B2,
        identity: identities["investor-b"],
        country: 276,
        countryName: "Germany",
      },
    ],
    state: {
      totalSupply: supply.toString(),
      balances: { A: await balanceOf(A), B: await balanceOf(B), C: await balanceOf(C), B2: await balanceOf(B2) },
    },
    setupTransactions: progress.transactions,
    mainFlow: Object.values(progress.flow).map((f) => ({
      ...f,
      ...(f.hash ? { explorer: explorerLink(network, "tx", f.hash) } : {}),
    })),
  };
  const out = join(root, "deployments", `${network.name}.json`);
  writeFileSync(out, toJson(record));
  log(`\nWrote ${out}`);
  log(`Token: ${a.token}`);
}

async function ensureFunded(chain: RpcChain, address: string): Promise<void> {
  try {
    await chain.server.getAccount(address);
  } catch {
    log(`Funding ${address} with Friendbot`);
    await chain.fund(address);
  }
}
