import { beforeEach, describe, expect, it } from "vitest";

import { buildDeployPlan } from "../src/deploy/plan.js";
import { runPlan } from "../src/deploy/runner.js";
import { TTL_WARNING_LEDGERS, discoverToken, hasErrors } from "../src/discovery.js";
import { ContractPanic, FakeChain } from "./fake-chain.js";
import { nodeWasm, sampleConfig, signer } from "./helpers.js";

const plan = buildDeployPlan(sampleConfig());
const a = plan.addresses;

let chain: FakeChain;
beforeEach(async () => {
  chain = new FakeChain();
  await runPlan(chain, signer, plan.steps, { wasm: nodeWasm });
});

const codes = async () => (await discoverToken(chain, a.token)).findings.map((f) => f.code);

describe("discovery", () => {
  it("finds every linked contract from the token address alone", async () => {
    const d = await discoverToken(chain, a.token);
    expect(d.token?.symbol).toBe("DPF");
    expect(d.compliance).toBe(a.compliance);
    expect(d.identityVerifier).toBe(a.identityVerifier);
    expect(d.identityRegistry).toBe(a.identityRegistry);
    expect(d.claimTopicsAndIssuers).toBe(a.claimTopicsAndIssuers);
    expect(d.topics).toEqual([
      { topic: 1, issuers: [a.claimIssuer] },
      { topic: 2, issuers: [a.claimIssuer] },
    ]);
    expect(d.issuers).toEqual([a.claimIssuer]);
    expect(d.modules.map((m) => m.kind).sort()).toEqual(
      ["country_allow", "country_restrict", "initial_lockup_period", "max_balance", "supply_limit", "time_transfers_limits", "transfer_allow"].sort(),
    );
    for (const m of d.modules) expect(m.missingHooks).toEqual([]);
    expect(d.contracts.every((c) => c.exists && c.codeVerified === true)).toBe(true);
    expect(d.findings).toEqual([]);
    expect(hasErrors(d)).toBe(false);
  });

  it("reports an address with no contract", async () => {
    const d = await discoverToken(chain, a.compliance.replace(/.$/, a.compliance.endsWith("A") ? "B" : "A"));
    expect(d.findings.map((f) => f.code)).toContain("token-missing");
  });

  it("reports a contract that is not a regulated token", async () => {
    const d = await discoverToken(chain, a.claimTopicsAndIssuers);
    expect(d.findings.map((f) => f.code)).toEqual(["not-rwa-token"]);
  });
});

describe("health check detects each missing binding", () => {
  it("token not bound to compliance", async () => {
    chain.mutate(a.compliance, (s) => (s.linked = []));
    expect(await codes()).toEqual(["compliance-unbound"]);
  });

  it("token not bound to identity registry", async () => {
    chain.mutate(a.identityRegistry, (s) => (s.linked = []));
    expect(await codes()).toEqual(["registry-unbound"]);
  });

  it("token without compliance or verifier", async () => {
    chain.override(a.token, "compliance", new ContractPanic(312));
    chain.override(a.token, "identity_verifier", new ContractPanic(313));
    const c = await codes();
    expect(c).toContain("compliance-not-set");
    expect(c).toContain("verifier-not-set");
  });

  it("verifier without registry or claim topics", async () => {
    chain.override(a.identityVerifier, "identity_registry_storage", new ContractPanic(310));
    chain.override(a.identityVerifier, "claim_topics_and_issuers", new ContractPanic(311));
    const c = await codes();
    expect(c).toContain("registry-not-set");
    expect(c).toContain("topics-not-set");
  });

  it("no required topics, and a topic without a trusted issuer", async () => {
    chain.mutate(a.claimTopicsAndIssuers, (s) => (s.issuers = {}));
    expect(await codes()).toEqual(["topic-without-issuer", "topic-without-issuer"]);
    chain.mutate(a.claimTopicsAndIssuers, (s) => (s.topics = []));
    expect(await codes()).toEqual(["no-topics"]);
  });

  it("module without compliance address", async () => {
    chain.mutate(a.modules.max_balance!, (s) => (s.compliance = {}));
    expect(await codes()).toEqual(["module-unbound"]);
  });

  it("module bound to another compliance contract", async () => {
    chain.mutate(a.modules.supply_limit!, (s) => (s.compliance = { [a.token]: a.claimIssuer }));
    expect(await codes()).toEqual(["module-wrong-compliance"]);
  });

  it("module that needs the identity registry but has none", async () => {
    chain.mutate(a.modules.country_allow!, (s) => (s.irs = {}));
    expect(await codes()).toEqual(["module-registry-not-set"]);
  });

  it("module pointing at another identity registry", async () => {
    chain.mutate(a.modules.time_transfers_limits!, (s) => (s.irs = { [a.token]: a.compliance }));
    expect(await codes()).toEqual(["module-wrong-registry"]);
  });

  it("module missing a hook it needs", async () => {
    chain.mutate(a.compliance, (s) => {
      const hooks = s.hooks as Record<string, string[]>;
      hooks.Created = hooks.Created!.filter((m) => m !== a.modules.max_balance);
    });
    const d = await discoverToken(chain, a.token);
    expect(d.findings.map((f) => [f.code, f.severity])).toEqual([["module-missing-hooks", "error"]]);
    expect(d.modules.find((m) => m.kind === "max_balance")?.missingHooks).toEqual(["Created"]);
  });

  it("unknown module is reported as unknown, never as a known rule", async () => {
    chain.override(a.modules.transfer_allow!, "name", "MysteryModule");
    const d = await discoverToken(chain, a.token);
    const m = d.modules.find((x) => x.address === a.modules.transfer_allow);
    expect(m?.kind).toBeNull();
    expect(m?.name).toBe("MysteryModule");
    expect(d.findings.map((f) => f.code)).toEqual(["module-unknown"]);
  });

  it("paused token", async () => {
    chain.override(a.token, "paused", true);
    expect(await codes()).toEqual(["token-paused"]);
  });

  it("contract storage expiring soon or archived", async () => {
    chain.mutate(a.compliance, (s) => (s.liveUntil = chain.ledger + TTL_WARNING_LEDGERS - 1));
    expect(await codes()).toEqual(["contract-expiring"]);
    chain.mutate(a.compliance, (s) => (s.liveUntil = chain.ledger - 1));
    expect(await codes()).toEqual(["contract-archived"]);
  });

  it("code that differs from the IssuerDesk build", async () => {
    chain.mutate(a.identityRegistry, (s) => (s.wasmHash = "ab".repeat(32)));
    const d = await discoverToken(chain, a.token);
    expect(d.findings.map((f) => [f.code, f.severity])).toEqual([["code-unverified", "info"]]);
    expect(d.contracts.find((c) => c.address === a.identityRegistry)?.codeVerified).toBe(false);
  });
});
