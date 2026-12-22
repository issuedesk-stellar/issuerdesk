import { claimIssuerCalls, complianceCalls, ctiCalls, registryCalls } from "../calls.js";
import { contractIdFor, saltFor } from "../contract-id.js";
import { fromHex } from "../bytes.js";
import { CORE_LABELS, MODULES, type ContractKind, type ModuleKind } from "../kinds.js";
import { networkByName } from "../network.js";
import { sc } from "../scval.js";
import { validateConfig, validateModule, type DeployConfig, type ModuleConfig } from "./config.js";
import { deployStep, invokeStep, moduleSetupSteps, uploadStep, type ModulePreset, type PlannedStep } from "./steps.js";

/** Addresses of every contract a plan creates or uses. */
export interface StackAddresses {
  claimTopicsAndIssuers: string;
  claimIssuer: string;
  identityRegistry: string;
  identityVerifier: string;
  compliance: string;
  token: string;
  modules: Partial<Record<ModuleKind, string>>;
}

export interface DeployPlan {
  config: DeployConfig;
  addresses: StackAddresses;
  steps: PlannedStep[];
}

/** Computes every contract address of a deployment without touching the network. */
export function planAddresses(config: DeployConfig): StackAddresses {
  const passphrase = networkByName(config.network).networkPassphrase;
  const at = (key: string) => contractIdFor(passphrase, config.deployer, saltFor(config.deploymentId, key));
  const modules: Partial<Record<ModuleKind, string>> = {};
  for (const m of config.modules) modules[m.kind] = at(`deploy:module:${m.kind}`);
  return {
    claimTopicsAndIssuers: at("deploy:claim_topics_and_issuers"),
    claimIssuer: config.issuer.mode === "deploy" ? at("deploy:claim_issuer") : config.issuer.address,
    identityRegistry: at("deploy:identity_registry"),
    identityVerifier: at("deploy:identity_verifier"),
    compliance: at("deploy:compliance"),
    token: at("deploy:token"),
    modules,
  };
}

/**
 * The complete, ordered list of transactions that deploys and wires a
 * regulated token, following `examples/rwa/README.md` at v0.8.0. Rules are
 * configured after the token exists, and each module is fully configured
 * before it is registered on its hooks.
 */
export function buildDeployPlan(config: DeployConfig): DeployPlan {
  const errors = validateConfig(config);
  if (errors.length) throw new Error(`Invalid deployment settings:\n- ${errors.join("\n- ")}`);

  const a = planAddresses(config);
  const admin = config.deployer;
  const manager = config.manager;
  const salt = (key: string) => saltFor(config.deploymentId, key);
  const steps: PlannedStep[] = [];

  // 1. Code uploads (shared by everyone; skipped when already on the network).
  const kinds: ContractKind[] = [
    "claim_topics_and_issuers",
    ...(config.issuer.mode === "deploy" ? (["claim_issuer"] as const) : []),
    "identity_registry",
    "identity_verifier",
    "compliance",
    "token",
    ...config.modules.map((m) => m.kind),
  ];
  for (const kind of kinds) {
    const label = kind in CORE_LABELS ? CORE_LABELS[kind as keyof typeof CORE_LABELS].label : MODULES[kind as ModuleKind].label;
    steps.push(uploadStep(kind, label.toLowerCase()));
  }

  // 2. Claim topics and issuers.
  steps.push(
    deployStep({
      key: "deploy:claim_topics_and_issuers",
      kind: "claim_topics_and_issuers",
      title: "Deploy the claim topics and issuers contract",
      detail: "Records which proofs investors need and which issuers are trusted to sign them.",
      deployer: admin,
      address: a.claimTopicsAndIssuers,
      salt: salt("deploy:claim_topics_and_issuers"),
      constructorArgs: [sc.address(admin), sc.address(manager)],
    }),
  );
  for (const topic of config.topics) {
    steps.push(
      invokeStep({
        key: `cti:topic:${topic}`,
        title: `Require proof topic ${topic}`,
        detail: `Every holder must have a valid proof for topic ${topic}.`,
        call: ctiCalls.addClaimTopic(a.claimTopicsAndIssuers, topic, manager),
        isDone: async (chain) =>
          (await chain.read<number[]>(a.claimTopicsAndIssuers, "get_claim_topics")).includes(topic),
      }),
    );
  }

  // 3. Claim issuer.
  if (config.issuer.mode === "deploy") {
    steps.push(
      deployStep({
        key: "deploy:claim_issuer",
        kind: "claim_issuer",
        title: "Deploy your claim issuer contract",
        detail: "This contract checks proofs signed with your issuer key. You are its owner.",
        deployer: admin,
        address: a.claimIssuer,
        salt: salt("deploy:claim_issuer"),
        constructorArgs: [sc.address(admin)],
      }),
    );
  }
  steps.push(
    invokeStep({
      key: "cti:trusted-issuer",
      title: "Trust the claim issuer",
      detail: `Proofs for topics ${config.topics.join(", ")} are accepted from ${a.claimIssuer}.`,
      call: ctiCalls.addTrustedIssuer(a.claimTopicsAndIssuers, a.claimIssuer, config.topics, manager),
      isDone: (chain) => chain.read<boolean>(a.claimTopicsAndIssuers, "is_trusted_issuer", [sc.address(a.claimIssuer)]),
    }),
  );
  if (config.issuer.mode === "deploy") {
    const publicKey = fromHex(config.issuer.signingPublicKey);
    for (const topic of config.topics) {
      steps.push(
        invokeStep({
          key: `issuer:key:${topic}`,
          title: `Allow your issuer key to sign topic ${topic}`,
          detail: `Registers public key ${config.issuer.signingPublicKey.slice(0, 12)}… for topic ${topic}. Only the public key goes on-chain.`,
          call: claimIssuerCalls.allowKey(a.claimIssuer, publicKey, a.claimTopicsAndIssuers, topic),
          isDone: (chain) =>
            chain.read<boolean>(a.claimIssuer, "is_key_allowed", [
              sc.bytes(publicKey),
              sc.address(a.claimTopicsAndIssuers),
              sc.u32(topic),
            ]),
        }),
      );
    }
  }

  // 4. Identity registry, verifier, compliance, token.
  steps.push(
    deployStep({
      key: "deploy:identity_registry",
      kind: "identity_registry",
      title: "Deploy the identity registry",
      detail: "Links investor wallets to their identity contracts and countries.",
      deployer: admin,
      address: a.identityRegistry,
      salt: salt("deploy:identity_registry"),
      constructorArgs: [sc.address(admin), sc.address(manager)],
    }),
    deployStep({
      key: "deploy:identity_verifier",
      kind: "identity_verifier",
      title: "Deploy the identity verifier",
      detail: "Combines the registry and the proof rules into a yes or no for each wallet.",
      deployer: admin,
      address: a.identityVerifier,
      salt: salt("deploy:identity_verifier"),
      constructorArgs: [
        sc.address(admin),
        sc.address(manager),
        sc.address(a.identityRegistry),
        sc.address(a.claimTopicsAndIssuers),
      ],
    }),
    deployStep({
      key: "deploy:compliance",
      kind: "compliance",
      title: "Deploy the compliance contract",
      detail: "Runs the rule modules on each transfer, mint and burn.",
      deployer: admin,
      address: a.compliance,
      salt: salt("deploy:compliance"),
      constructorArgs: [sc.address(admin), sc.address(manager)],
    }),
    deployStep({
      key: "deploy:token",
      kind: "token",
      title: `Deploy the token ${config.token.symbol}`,
      detail: `Creates "${config.token.name}" (${config.token.symbol}) with 7 decimals, linked to the compliance contract and identity verifier.`,
      deployer: admin,
      address: a.token,
      salt: salt("deploy:token"),
      constructorArgs: [
        sc.string(config.token.name),
        sc.string(config.token.symbol),
        sc.address(admin),
        sc.address(manager),
        sc.address(a.compliance),
        sc.address(a.identityVerifier),
      ],
    }),
    invokeStep({
      key: "bind:identity_registry",
      title: "Bind the token to the identity registry",
      detail: "The registry records that it serves this token.",
      call: registryCalls.bindToken(a.identityRegistry, a.token, manager),
      isDone: async (chain) => (await chain.read<string[]>(a.identityRegistry, "linked_tokens")).includes(a.token),
    }),
    invokeStep({
      key: "bind:compliance",
      title: "Bind the token to the compliance contract",
      detail: "The compliance contract accepts hook calls from this token.",
      call: complianceCalls.bindToken(a.compliance, a.token, manager),
      isDone: async (chain) => (await chain.read<string[]>(a.compliance, "linked_tokens")).includes(a.token),
    }),
  );

  // 5. Rule modules: deploy, bind, configure, then register.
  for (const m of config.modules) {
    const address = a.modules[m.kind]!;
    steps.push(
      deployStep({
        key: `deploy:module:${m.kind}`,
        kind: m.kind,
        title: `Deploy the ${MODULES[m.kind].label} rule`,
        detail: MODULES[m.kind].description,
        deployer: admin,
        address,
        salt: salt(`deploy:module:${m.kind}`),
        constructorArgs: [sc.address(admin), sc.address(manager)],
      }),
      ...moduleSetupSteps({
        module: address,
        config: m,
        token: a.token,
        compliance: a.compliance,
        identityRegistry: a.identityRegistry,
        operator: manager,
      }),
    );
  }

  return { config, addresses: a, steps };
}

/**
 * Steps that add one rule module to a token that already exists: upload the
 * code if needed, deploy the module, bind it, connect the registry, load
 * existing balances (preset), set the policy, and register it on its hooks.
 * `planId` fixes the module's address so an interrupted run resumes.
 */
export function addModulePlan(args: {
  networkPassphrase: string;
  planId: string;
  config: ModuleConfig;
  token: string;
  compliance: string;
  identityRegistry: string;
  /** Deploys the module and becomes its admin; also the operator, so it needs the manager role on compliance. */
  operator: string;
  preset?: ModulePreset;
  decimals?: number;
}): { address: string; steps: PlannedStep[] } {
  const problems = validateModule(args.config);
  if (problems.length) throw new Error(problems.join(" "));
  const key = `module:${args.token}:${args.config.kind}`;
  const salt = saltFor(args.planId, key);
  const address = contractIdFor(args.networkPassphrase, args.operator, salt);
  const info = MODULES[args.config.kind];
  const steps: PlannedStep[] = [
    uploadStep(args.config.kind, info.label.toLowerCase()),
    deployStep({
      key: `deploy:${key}`,
      kind: args.config.kind,
      title: `Deploy the ${info.label} rule`,
      detail: info.description,
      deployer: args.operator,
      address,
      salt,
      constructorArgs: [sc.address(args.operator), sc.address(args.operator)],
    }),
    ...moduleSetupSteps({
      module: address,
      config: args.config,
      token: args.token,
      compliance: args.compliance,
      identityRegistry: args.identityRegistry,
      operator: args.operator,
      ...(args.preset ? { preset: args.preset } : {}),
      ...(args.decimals !== undefined ? { decimals: args.decimals } : {}),
    }),
  ];
  return { address, steps };
}
