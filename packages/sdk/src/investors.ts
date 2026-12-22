import { identityCalls, registryCalls } from "./calls.js";
import type { ChainClient } from "./chain.js";
import { decodeClaimData, type SignedClaim } from "./claims.js";
import { contractIdFor, saltFor } from "./contract-id.js";
import { deployStep, invokeStep, uploadStep, type PlannedStep } from "./deploy/steps.js";
import { decodeCountryData, sc, type CountryRelation } from "./scval.js";

/** A proof stored in an identity contract, as `get_claim` returns it. */
export interface StoredClaim {
  id: Uint8Array;
  topic: number;
  scheme: number;
  issuer: string;
  signature: Uint8Array;
  data: Uint8Array;
  uri: string;
  validUntil: bigint | null;
}

/** The address of the identity contract IssuerDesk deploys for `wallet` and `token`. */
export function identityAddressFor(networkPassphrase: string, deployer: string, token: string, wallet: string): string {
  return contractIdFor(networkPassphrase, deployer, saltFor(`identity:${token}`, wallet));
}

export async function readClaims(chain: ChainClient, identity: string, topics: number[]): Promise<StoredClaim[]> {
  const out: StoredClaim[] = [];
  for (const topic of topics) {
    const ids = await chain.read<Uint8Array[]>(identity, "get_claim_ids_by_topic", [sc.u32(topic)]);
    for (const id of ids) {
      const c = await chain.read<{
        topic: number;
        scheme: number;
        issuer: string;
        signature: Uint8Array;
        data: Uint8Array;
        uri: string;
      }>(identity, "get_claim", [sc.bytes(id)]);
      const data = new Uint8Array(c.data);
      out.push({
        id: new Uint8Array(id),
        topic: c.topic,
        scheme: c.scheme,
        issuer: c.issuer,
        signature: new Uint8Array(c.signature),
        data,
        uri: c.uri,
        validUntil: decodeClaimData(data)?.validUntil ?? null,
      });
    }
  }
  return out;
}

/** Asks the claim issuer whether a stored proof is valid right now. Returns the error code when not. */
export async function checkClaim(
  chain: ChainClient,
  identity: string,
  claim: Pick<StoredClaim, "topic" | "scheme" | "issuer" | "signature" | "data">,
): Promise<{ ok: true } | { ok: false; code: number | null }> {
  const res = await chain.tryRead(claim.issuer, "is_claim_valid", [
    sc.address(identity),
    sc.u32(claim.topic),
    sc.u32(claim.scheme),
    sc.bytes(claim.signature),
    sc.bytes(claim.data),
  ]);
  return res.ok ? { ok: true } : { ok: false, code: res.code };
}

/** Registry record for a wallet: its identity and countries, or null when unregistered. */
export async function readRegistration(
  chain: ChainClient,
  registry: string,
  wallet: string,
): Promise<{ identity: string; countries: CountryRelation[] } | null> {
  const identity = await chain.tryRead<string>(registry, "stored_identity", [sc.address(wallet)]);
  if (!identity.ok) return null;
  const raw = await chain.read<unknown[]>(registry, "get_country_data_entries", [sc.address(wallet)]);
  return {
    identity: identity.value,
    countries: raw.map(decodeCountryData).filter((c): c is CountryRelation => c !== null),
  };
}

export interface OnboardingInput {
  networkPassphrase: string;
  token: string;
  identityRegistry: string;
  /** Account that deploys the identity contract and signs registry calls (needs the manager role). */
  operator: string;
  wallet: string;
  /** Owner of the identity contract. Only the owner can add proofs to it. */
  identityOwner: string;
  /** An identity contract that already exists; when absent, one is deployed. */
  existingIdentity?: string;
  countries: CountryRelation[];
  /** Proofs signed by the issuer key, for the identity address this plan uses. */
  claims: SignedClaim[];
}

/**
 * Steps that onboard one investor: deploy an identity contract, attach the
 * signed proofs, and register wallet, identity and countries. Each step
 * checks the chain first, so onboarding can be resumed.
 */
export function onboardingSteps(input: OnboardingInput): { identity: string; steps: PlannedStep[] } {
  const identity =
    input.existingIdentity ?? identityAddressFor(input.networkPassphrase, input.operator, input.token, input.wallet);
  const steps: PlannedStep[] = [];
  if (!input.existingIdentity) {
    steps.push(uploadStep("identity", "identity"));
    steps.push(
      deployStep({
        key: `identity:${input.wallet}`,
        kind: "identity",
        title: "Create the investor's identity contract",
        detail: `Deploys an identity contract owned by ${input.identityOwner}. It will hold this investor's proofs.`,
        deployer: input.operator,
        address: identity,
        salt: saltFor(`identity:${input.token}`, input.wallet),
        constructorArgs: [sc.address(input.identityOwner)],
      }),
    );
  }
  for (const claim of input.claims) {
    steps.push(
      invokeStep({
        key: `claim:${input.wallet}:${claim.topic}`,
        title: `Attach the proof for topic ${claim.topic}`,
        detail: `Stores the issuer's signed proof (valid until ${new Date(Number(claim.validUntil) * 1000).toISOString().slice(0, 10)}) in the identity contract. It holds no personal data.`,
        call: identityCalls.addClaim(identity, { ...claim, uri: "" }),
        isDone: async (chain) => {
          const stored = await readClaims(chain, identity, [claim.topic]);
          for (const c of stored) {
            if (c.issuer !== claim.issuer) continue;
            if ((await checkClaim(chain, identity, c)).ok && (c.validUntil ?? 0n) >= claim.validUntil) return true;
          }
          return false;
        },
      }),
    );
  }
  steps.push(
    invokeStep({
      key: `register:${input.wallet}`,
      title: "Register the wallet in the identity registry",
      detail: `Links ${input.wallet} to its identity with countries ${input.countries.map((c) => c.code).join(", ")}.`,
      call: registryCalls.addIdentity(input.identityRegistry, input.wallet, identity, input.countries, input.operator),
      isDone: async (chain) => (await readRegistration(chain, input.identityRegistry, input.wallet))?.identity === identity,
    }),
  );
  return { identity, steps };
}
