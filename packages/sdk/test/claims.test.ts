import { describe, expect, it } from "vitest";

import vector from "./fixtures/claim-signing-vector.json" with { type: "json" };
import { fromHex, toHex } from "../src/bytes.js";
import {
  buildClaimMessage,
  claimFromFile,
  claimToFile,
  decodeClaimData,
  encodeClaimData,
  generateIssuerKey,
  issuerKeyFromSeed,
  signClaim,
} from "../src/claims.js";
import { decryptIssuerKey, encryptIssuerKey } from "../src/keyfile.js";

// The vector was produced by contracts/integration-tests, and the real
// claim issuer contract accepted its signature (and refused a tampered one).
describe("proof signing matches the contract's check", () => {
  const key = issuerKeyFromSeed(fromHex(vector.seed));

  it("derives the same public key", () => {
    expect(toHex(key.publicKey)).toBe(vector.publicKey);
  });

  it("builds the same message bytes", () => {
    const message = buildClaimMessage({
      networkPassphrase: vector.networkPassphrase,
      claimIssuer: vector.claimIssuer,
      identity: vector.identity,
      topic: vector.topic,
      nonce: vector.nonce,
      data: fromHex(vector.data),
    });
    expect(toHex(message)).toBe(vector.message);
  });

  it("produces the same signature data", () => {
    const claim = signClaim({
      key,
      networkPassphrase: vector.networkPassphrase,
      claimIssuer: vector.claimIssuer,
      identity: vector.identity,
      topic: vector.topic,
      createdAt: BigInt(vector.createdAt),
      validUntil: BigInt(vector.validUntil),
    });
    expect(toHex(claim.data)).toBe(vector.data);
    expect(toHex(claim.signature)).toBe(vector.signature);
    expect(claim.scheme).toBe(101);
  });

  it("encodes and decodes validity dates", () => {
    const data = encodeClaimData(10n, 20n);
    expect(decodeClaimData(data)).toEqual({ createdAt: 10n, validUntil: 20n });
    expect(() => encodeClaimData(20n, 20n)).toThrow();
    expect(decodeClaimData(new Uint8Array(3))).toBeNull();
  });

  it("round-trips a proof file", () => {
    const k = generateIssuerKey();
    const claim = signClaim({
      key: k,
      networkPassphrase: vector.networkPassphrase,
      claimIssuer: vector.claimIssuer,
      identity: vector.identity,
      topic: 1,
      createdAt: 1n,
      validUntil: 2n,
    });
    const back = claimFromFile(claimToFile(claim, vector.identity, "testnet"));
    expect(toHex(back.signature)).toBe(toHex(claim.signature));
    expect(back.identity).toBe(vector.identity);
  });
});

describe("issuer key files", () => {
  it("encrypts and decrypts with the right password only", async () => {
    const k = generateIssuerKey();
    const file = await encryptIssuerKey(k, "correct horse battery", "testnet");
    expect(JSON.stringify(file)).not.toContain(toHex(k.seed));
    const back = await decryptIssuerKey(file, "correct horse battery");
    expect(toHex(back.seed)).toBe(toHex(k.seed));
    await expect(decryptIssuerKey(file, "wrong password")).rejects.toThrow(/Wrong password/);
    await expect(encryptIssuerKey(k, "short", "testnet")).rejects.toThrow();
  });
});
