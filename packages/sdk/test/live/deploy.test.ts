import { describe, expect, it } from "vitest";

import { toHex } from "../../src/bytes.js";
import { generateIssuerKey } from "../../src/claims.js";
import { newDeploymentId, type DeployConfig } from "../../src/deploy/config.js";
import { buildDeployPlan } from "../../src/deploy/plan.js";
import { planStatus, runPlan } from "../../src/deploy/runner.js";
import { nodeWasm } from "../helpers.js";
import { chain, fundedSigner, network } from "./env.js";

describe(`deployment on ${network.name}`, () => {
  it("deploys the full stack, survives two interruptions, and never repeats a step", async () => {
    const { signer } = await fundedSigner();
    const config: DeployConfig = {
      version: 1,
      deploymentId: newDeploymentId(),
      network: network.name,
      deployer: signer.address,
      manager: signer.address,
      token: { name: "Live Test Fund", symbol: "LTF" },
      topics: [1],
      issuer: { mode: "deploy", signingPublicKey: toHex(generateIssuerKey().publicKey) },
      modules: [
        { kind: "country_allow", countries: [840] },
        { kind: "max_balance", max: "5000000000" },
        { kind: "supply_limit", limit: "10000000000000" },
      ],
    };
    const plan = buildDeployPlan(config);
    const hashes: string[] = [];

    // Stop after 6 transactions, as if the tab were closed.
    const c1 = new AbortController();
    await runPlan(chain, signer, plan.steps, {
      wasm: nodeWasm,
      signal: c1.signal,
      onEvent: (e) => {
        if (e.type === "done") {
          hashes.push(e.tx.hash);
          if (hashes.length === 6) c1.abort();
        }
      },
    });
    const afterFirst = (await planStatus(chain, plan.steps)).filter(Boolean).length;
    expect(afterFirst).toBeGreaterThanOrEqual(6);

    // Stop again a few steps later.
    const c2 = new AbortController();
    let second = 0;
    await runPlan(chain, signer, plan.steps, {
      wasm: nodeWasm,
      signal: c2.signal,
      onEvent: (e) => {
        if (e.type === "done") {
          hashes.push(e.tx.hash);
          if (++second === 5) c2.abort();
        }
      },
    });

    // Resume to the end.
    const final = await runPlan(chain, signer, plan.steps, {
      wasm: nodeWasm,
      onEvent: (e) => {
        if (e.type === "done") hashes.push(e.tx.hash);
      },
    });
    expect(final.complete).toBe(true);
    expect((await planStatus(chain, plan.steps)).every(Boolean)).toBe(true);
    expect(new Set(hashes).size).toBe(hashes.length);
    // Every transaction sent was a step that had not been done yet: uploads
    // already on the network are skipped, nothing else is ever repeated.
    const uploadsSkipped = plan.steps.filter((s) => s.kind === "upload").length;
    expect(hashes.length).toBeLessThanOrEqual(plan.steps.length);
    expect(hashes.length).toBeGreaterThanOrEqual(plan.steps.length - uploadsSkipped);

    // The wiring is real.
    const a = plan.addresses;
    expect(await chain.read<string>(a.token, "compliance")).toBe(a.compliance);
    expect(await chain.read<string>(a.token, "symbol")).toBe("LTF");
    expect(await chain.read<string[]>(a.compliance, "linked_tokens")).toContain(a.token);
  });
});
