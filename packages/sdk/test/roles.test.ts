import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";

import { buildDeployPlan } from "../src/deploy/plan.js";
import { runPlan } from "../src/deploy/runner.js";
import { ACTION_REQUIREMENTS, canPerform, describeRequirement, getAdmin, hasManagerRole, readRoles, type Action } from "../src/roles.js";
import { FakeChain } from "./fake-chain.js";
import { nodeWasm, sampleConfig, signer } from "./helpers.js";

async function deployed() {
  const plan = buildDeployPlan(sampleConfig({ modules: [{ kind: "country_allow", countries: [840] }] }));
  const chain = new FakeChain();
  await runPlan(chain, signer, plan.steps, { wasm: nodeWasm });
  const a = plan.addresses;
  const contracts = { token: a.token, compliance: a.compliance, claimTopicsAndIssuers: a.claimTopicsAndIssuers, identityRegistry: a.identityRegistry, claimIssuers: [a.claimIssuer] };
  return { chain, a, contracts };
}

describe("role checks", () => {
  it("finds every role the deployer holds, including on the identity registry, which does not export has_role", async () => {
    const { chain, a, contracts } = await deployed();
    expect((await chain.tryRead(a.identityRegistry, "has_role")).ok).toBe(false);
    expect(await hasManagerRole(chain, a.identityRegistry, signer.address)).toBe(true);
    expect(await getAdmin(chain, a.identityRegistry)).toBe(signer.address);
    const roles = await readRoles(chain, contracts, signer.address);
    expect(roles).toMatchObject({ tokenAdmin: true, tokenManager: true, complianceManager: true, topicsManager: true, registryManager: true });
    expect(roles.issuerOwner[a.claimIssuer]).toBe(true);
    for (const action of Object.keys(ACTION_REQUIREMENTS) as Action[]) {
      const req = ACTION_REQUIREMENTS[action];
      if (req.kind === "owner" || (req.kind !== "holder" && req.contract === "module")) continue;
      expect(canPerform(roles, action), action).toBe(true);
    }
  });

  it("gives another wallet no role, so privileged buttons are not offered", async () => {
    const { chain, contracts } = await deployed();
    const stranger = Keypair.random().publicKey();
    const roles = await readRoles(chain, contracts, stranger);
    expect(roles).toMatchObject({ tokenAdmin: false, tokenManager: false, complianceManager: false, topicsManager: false, registryManager: false });
    for (const action of ["mint", "burn", "freeze", "partial_freeze", "forced_transfer", "recover", "pause", "register_identity", "recover_identity", "manage_topics", "register_module"] as Action[]) {
      expect(canPerform(roles, action), action).toBe(false);
    }
    expect(canPerform(roles, "transfer")).toBe(true);
  });

  it("names the role each action needs", () => {
    expect(describeRequirement(ACTION_REQUIREMENTS.mint)).toBe("Needs the manager role on the token.");
    expect(describeRequirement(ACTION_REQUIREMENTS.pause)).toBe("Needs the admin of the token.");
    expect(describeRequirement(ACTION_REQUIREMENTS.recover_identity)).toBe("Needs the manager role on the identity registry.");
    expect(describeRequirement(ACTION_REQUIREMENTS.add_claim)).toBe("Needs the owner of the identity contract.");
    expect(describeRequirement(ACTION_REQUIREMENTS.transfer)).toBe("Needs the sending wallet's signature.");
  });
});
