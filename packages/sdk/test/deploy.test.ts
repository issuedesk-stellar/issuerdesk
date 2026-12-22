import { describe, expect, it } from "vitest";

import { validateConfig } from "../src/deploy/config.js";
import { buildDeployPlan, planAddresses } from "../src/deploy/plan.js";
import { planStatus, runPlan } from "../src/deploy/runner.js";
import { FakeChain } from "./fake-chain.js";
import { nodeWasm, sampleConfig, signer } from "./helpers.js";

const plan = buildDeployPlan(sampleConfig());
const N = plan.steps.length;

describe("deployment plan", () => {
  it("follows the upstream order: token exists before rules, rules configured before hooks", () => {
    const keys = plan.steps.map((s) => s.key);
    const tokenAt = keys.indexOf("deploy:token");
    for (const kind of ["country_allow", "max_balance", "time_transfers_limits"]) {
      const firstConfig = keys.findIndex((k) => k.startsWith(`module:${kind}:`) && !k.includes(":hook:"));
      const firstHook = keys.findIndex((k) => k.startsWith(`module:${kind}:hook:`));
      expect(firstConfig).toBeGreaterThan(tokenAt);
      expect(firstHook).toBeGreaterThan(firstConfig);
      const lastConfig = keys.findLastIndex((k) => k.startsWith(`module:${kind}:`) && !k.includes(":hook:"));
      expect(firstHook).toBeGreaterThan(lastConfig);
    }
    expect(keys.indexOf("bind:compliance")).toBeGreaterThan(tokenAt);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("lists a title and a plain description for every transaction", () => {
    for (const step of plan.steps) {
      expect(step.title.length).toBeGreaterThan(5);
      expect(step.detail.length).toBeGreaterThan(10);
    }
  });

  it("computes addresses deterministically per deployment id", () => {
    expect(planAddresses(sampleConfig())).toEqual(plan.addresses);
    const other = planAddresses(sampleConfig({ deploymentId: "f".repeat(32) }));
    expect(other.token).not.toBe(plan.addresses.token);
  });

  it("rejects invalid settings with plain messages", () => {
    const errors = validateConfig(
      sampleConfig({
        token: { name: "", symbol: "BAD SYMBOL" },
        topics: [],
        modules: [{ kind: "country_allow", countries: [] }, { kind: "max_balance", max: "0" }],
      }),
    );
    expect(errors).toContain("Token name must be 1 to 64 characters.");
    expect(errors).toContain("Symbol must be 1 to 12 letters or digits.");
    expect(errors).toContain("Choose at least one required proof topic.");
    expect(errors).toContain("Allow at least one country.");
    expect(errors).toContain("Maximum balance must be a positive amount.");
    expect(validateConfig(sampleConfig({ manager: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" }))[0]).toMatch(
      /manager role/,
    );
  });
});

describe("deployment runner", () => {
  it("deploys the complete stack, then does nothing on a second run", async () => {
    const chain = new FakeChain();
    const first = await runPlan(chain, signer, plan.steps, { wasm: nodeWasm });
    expect(first.complete).toBe(true);
    expect(first.executed).toHaveLength(N);
    expect((await planStatus(chain, plan.steps)).every(Boolean)).toBe(true);

    const second = await runPlan(chain, signer, plan.steps, { wasm: nodeWasm });
    expect(second.executed).toHaveLength(0);
    expect(second.skipped).toHaveLength(N);
    expect(chain.applied).toHaveLength(N);
  });

  it(`resumes after stopping at every single step (${N} steps), never repeating one`, async () => {
    for (let k = 0; k < N; k++) {
      const chain = new FakeChain();
      chain.failBefore = k + 1;
      const events: string[] = [];
      await expect(
        runPlan(chain, signer, plan.steps, { wasm: nodeWasm, onEvent: (e) => events.push(e.type) }),
      ).rejects.toThrow(/network failure/);
      expect(events.at(-1)).toBe("fail");
      expect(chain.applied).toHaveLength(k);

      chain.failBefore = null;
      const resumed = await runPlan(chain, signer, plan.steps, { wasm: nodeWasm });
      expect(resumed.complete).toBe(true);
      expect(resumed.skipped).toHaveLength(k);
      expect(resumed.executed.map((e) => e.key)).toEqual(plan.steps.slice(k).map((s) => s.key));
      expect(chain.applied).toHaveLength(N);
    }
  });

  it("treats a transaction whose confirmation was lost as done, at every step", async () => {
    for (let k = 0; k < N; k++) {
      const chain = new FakeChain();
      chain.failAfter = k + 1;
      const run = await runPlan(chain, signer, plan.steps, { wasm: nodeWasm });
      expect(run.complete).toBe(true);
      expect(chain.applied).toHaveLength(N);
      expect(run.skipped).toEqual([plan.steps[k]!.key]);
    }
  });

  it("resumes after a refresh: a new runner on the same chain picks up where the old one stopped", async () => {
    const chain = new FakeChain();
    const controller = new AbortController();
    let seen = 0;
    await runPlan(chain, signer, plan.steps, {
      wasm: nodeWasm,
      signal: controller.signal,
      onEvent: (e) => {
        if (e.type === "done" && ++seen === 10) controller.abort();
      },
    });
    expect(chain.applied).toHaveLength(10);
    const fresh = buildDeployPlan(structuredClone(plan.config));
    const status = await planStatus(chain, fresh.steps);
    expect(status.filter(Boolean)).toHaveLength(10);
    const resumed = await runPlan(chain, signer, fresh.steps, { wasm: nodeWasm });
    expect(resumed.executed).toHaveLength(N - 10);
    expect(chain.applied).toHaveLength(N);
  });

  it("skips code uploads that someone else already made", async () => {
    const chain = new FakeChain();
    for (const s of plan.steps.filter((s) => s.kind === "upload")) chain.codes.add(s.target);
    const run = await runPlan(chain, signer, plan.steps, { wasm: nodeWasm });
    expect(run.skipped.every((k) => k.startsWith("upload:"))).toBe(true);
    expect(run.executed.some((e) => e.key.startsWith("upload:"))).toBe(false);
  });
});
