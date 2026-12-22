import { Address, Keypair, hash } from "@stellar/stellar-sdk";

import { concatBytes, fromHex, randomBytes, readU64be, toHex, u32be, u64be } from "./bytes.js";
import { SCHEME_ED25519 } from "./kinds.js";

/**
 * Proof (claim) signing for the example claim issuer (Ed25519, scheme 101).
 * Signing happens on the user's device; only the signature and the validity
 * dates go on-chain.
 */
export interface IssuerKey {
  /** 32-byte Ed25519 seed. Keep secret. */
  seed: Uint8Array;
  /** 32-byte Ed25519 public key. */
  publicKey: Uint8Array;
}

export function generateIssuerKey(): IssuerKey {
  return issuerKeyFromSeed(randomBytes(32));
}

export function issuerKeyFromSeed(seed: Uint8Array): IssuerKey {
  if (seed.length !== 32) throw new Error("An issuer seed is 32 bytes.");
  return { seed, publicKey: Keypair.fromRawEd25519Seed(seed).rawPublicKey() };
}

/** `created_at (u64 BE) || valid_until (u64 BE)`, in ledger-timestamp seconds. */
export function encodeClaimData(createdAt: bigint, validUntil: bigint): Uint8Array {
  if (validUntil <= createdAt) throw new Error("A proof must expire after it is created.");
  return concatBytes(u64be(createdAt), u64be(validUntil));
}

export function decodeClaimData(data: Uint8Array): { createdAt: bigint; validUntil: bigint } | null {
  if (data.length < 16) return null;
  return { createdAt: readU64be(data, 0), validUntil: readU64be(data, 8) };
}

/** XDR of `ScVal::Address`, as `Address::to_xdr` produces it inside Soroban. */
function addressXdr(address: string): Uint8Array {
  return new Uint8Array(Address.fromString(address).toScVal().toXDR());
}

/**
 * The message the claim issuer verifies:
 * `0x01 || network_id || issuer || identity || topic (u32 BE) || nonce (u32 BE) || claim_data`.
 */
export function buildClaimMessage(args: {
  networkPassphrase: string;
  claimIssuer: string;
  identity: string;
  topic: number;
  nonce?: number;
  data: Uint8Array;
}): Uint8Array {
  return concatBytes(
    new Uint8Array([0x01]),
    new Uint8Array(hash(args.networkPassphrase)),
    addressXdr(args.claimIssuer),
    addressXdr(args.identity),
    u32be(args.topic),
    u32be(args.nonce ?? 0),
    args.data,
  );
}

export interface SignedClaim {
  topic: number;
  scheme: number;
  issuer: string;
  /** `public_key (32) || signature (64)` */
  signature: Uint8Array;
  data: Uint8Array;
  validUntil: bigint;
}

export function signClaim(args: {
  key: IssuerKey;
  networkPassphrase: string;
  claimIssuer: string;
  identity: string;
  topic: number;
  createdAt: bigint;
  validUntil: bigint;
  nonce?: number;
}): SignedClaim {
  const data = encodeClaimData(args.createdAt, args.validUntil);
  const message = buildClaimMessage({ ...args, data });
  const signature = Keypair.fromRawEd25519Seed(args.key.seed).sign(message);
  return {
    topic: args.topic,
    scheme: SCHEME_ED25519,
    issuer: args.claimIssuer,
    signature: concatBytes(args.key.publicKey, new Uint8Array(signature)),
    data,
    validUntil: args.validUntil,
  };
}

/** Portable form of a signed proof, handed from the issuer to the identity owner. */
export interface ClaimFile {
  type: "issuerdesk-claim";
  version: 1;
  network: string;
  identity: string;
  topic: number;
  scheme: number;
  issuer: string;
  signature: string;
  data: string;
  validUntil: string;
}

export function claimToFile(claim: SignedClaim, identity: string, network: string): ClaimFile {
  return {
    type: "issuerdesk-claim",
    version: 1,
    network,
    identity,
    topic: claim.topic,
    scheme: claim.scheme,
    issuer: claim.issuer,
    signature: toHex(claim.signature),
    data: toHex(claim.data),
    validUntil: claim.validUntil.toString(),
  };
}

export function claimFromFile(file: ClaimFile): SignedClaim & { identity: string } {
  if (file.type !== "issuerdesk-claim" || file.version !== 1) throw new Error("Not an IssuerDesk proof file.");
  return {
    identity: file.identity,
    topic: file.topic,
    scheme: file.scheme,
    issuer: file.issuer,
    signature: fromHex(file.signature),
    data: fromHex(file.data),
    validUntil: BigInt(file.validUntil),
  };
}
