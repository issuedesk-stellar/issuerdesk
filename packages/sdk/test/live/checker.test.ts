import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { parseAmount } from "../../src/amounts.js";
import { checkTransfer } from "../../src/checker/check.js";
import { discoverToken } from "../../src/discovery.js";
import { chain, network } from "./env.js";

/**
 * Runs the checker against the demo token that scripts/deploy-testnet.sh set
 * up on this network (deployments/<network>.json), and requires the
 * explanation to agree with the network simulation in every case.
 */
const file = new URL(`../../../../deployments/${network.name}.json`, import.meta.url);
const deployment = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;

describe.skipIf(!deployment)(`transfer checker on ${network.name} demo token`, () => {
  const wallet = (label: string) => deployment.demoInvestors.find((i: { label: string }) => i.label.startsWith(label)).wallet as string;

  const cases = [
    { name: "allowed transfer", q: () => ({ from: wallet("Demo investor A "), to: wallet("Demo investor C "), amount: "1" }), code: null },
    { name: "partly frozen sender", q: () => ({ from: wallet("Demo investor C "), to: wallet("Demo investor A "), amount: "95" }), code: 303 },
    { name: "frozen recipient", q: () => ({ from: wallet("Demo investor A "), to: wallet("Demo investor B "), amount: "1" }), code: 302 },
    { name: "frozen recovered sender", q: () => ({ from: wallet("Demo investor B, recovered"), to: wallet("Demo investor A "), amount: "1" }), code: 302 },
  ];

  it.each(cases)("$name", async ({ q, code }) => {
    const d = await discoverToken(chain, deployment.token.address);
    const { from, to, amount } = q();
    const r = await checkTransfer(chain, { operation: "transfer", token: deployment.token.address, from, to, amount: parseAmount(amount) }, d);
    expect(r.agreement).toBe("agree");
    expect(r.simulation.code).toBe(code);
    expect(r.allowed).toBe(code === null);
  });

  it("mint above the balance limit", async () => {
    const r = await checkTransfer(chain, {
      operation: "mint",
      token: deployment.token.address,
      to: wallet("Demo investor A "),
      amount: parseAmount("2000000"),
      operator: deployment.deployer,
    });
    expect(r.agreement).toBe("agree");
    expect(r.simulation.code).toBe(393);
  });
});
