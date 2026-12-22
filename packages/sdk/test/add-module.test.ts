import { describe, expect, it } from "vitest";

import { buildDeployPlan, addModulePlan } from "../src/deploy/plan.js";
import { runPlan } from "../src/deploy/runner.js";
import { discoverToken } from "../src/discovery.js";
import { LOCAL } from "../src/network.js";
import { FakeChain } from "./fake-chain.js";
import { nodeWasm, sampleConfig, signer } from "./helpers.js";

describe("adding a rule module to an existing token", () => {
  it("deploys, presets existing balances, configures and registers the module, and resumes without repeats", async () => {
    const base = buildDeployPlan(sampleConfig({ modules: [{ kind: "country_allow", countries: [840] }] }));
    const chain = new FakeChain();
    await runPlan(chain, signer, base.steps, { wasm: nodeWasm });
    const a = base.addresses;
    const identity = a.claimIssuer; // any contract address works as an identity key here
    const plan = addModulePlan({
      networkPassphrase: LOCAL.networkPassphrase,
      planId: "11".repeat(16),
      config: { kind: "max_balance", max: "5000000000" },
      token: a.token,
      compliance: a.compliance,
      identityRegistry: a.identityRegistry,
      operator: signer.address,
      preset: { identityBalances: [{ identity, balance: 1_000_000_000n }] },
    });
    const keys = plan.steps.map((s) => s.key);
    expect(keys.indexOf(keys.find((k) => k.includes(":preset:"))!)).toBeLessThan(keys.indexOf(keys.find((k) => k.includes(":hook:"))!));

    chain.failBefore = chain.submits + 4;
    await expect(runPlan(chain, signer, plan.steps, { wasm: nodeWasm })).rejects.toThrow();
    chain.failBefore = null;
    const before = chain.submits;
    const summary = await runPlan(chain, signer, plan.steps, { wasm: nodeWasm });
    expect(summary.complete).toBe(true);
    expect(chain.applied.filter((x) => x.startsWith("deploy:max_balance"))).toHaveLength(1);

    const again = await runPlan(chain, signer, plan.steps, { wasm: nodeWasm });
    expect(again.executed).toEqual([]);
    expect(chain.submits).toBe(before + summary.executed.length);

    const d = await discoverToken(chain, a.token);
    expect(d.modules.map((m) => m.kind)).toContain("max_balance");
    expect(d.findings).toEqual([]);
  });

  it("rejects an invalid module setting before planning", () => {
    expect(() =>
      addModulePlan({
        networkPassphrase: LOCAL.networkPassphrase,
        planId: "22".repeat(16),
        config: { kind: "country_allow", countries: [] },
        token: "C",
        compliance: "C",
        identityRegistry: "C",
        operator: signer.address,
      }),
    ).toThrow("Allow at least one country.");
  });
});
