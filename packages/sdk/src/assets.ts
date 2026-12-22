import { Asset, Keypair, Operation, xdr } from "@stellar/stellar-sdk";

import type { NetworkConfig } from "./network.js";

/** Circle's testnet USDC (classic asset and its Stellar Asset Contract). */
export const TESTNET_USDC = {
  code: "USDC",
  issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  contract: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
} as const;

/** The native XLM Stellar Asset Contract on testnet. */
export const TESTNET_XLM_CONTRACT = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";

/** USDC for a network, or null where there is none (a local quickstart). */
export function usdcFor(network: NetworkConfig): typeof TESTNET_USDC | null {
  return network.name === "testnet" ? TESTNET_USDC : null;
}

export interface Trustline {
  /** Balance in stroops (7 decimals). */
  balance: bigint;
  limit: bigint;
  authorized: boolean;
}

export function trustlineKey(account: string, code: string, issuer: string): xdr.LedgerKey {
  return xdr.LedgerKey.trustline(
    new xdr.LedgerKeyTrustLine({
      accountId: Keypair.fromPublicKey(account).xdrAccountId(),
      asset: new Asset(code, issuer).toTrustLineXdrObject(),
    }),
  );
}

export function decodeTrustline(data: xdr.LedgerEntryData): Trustline | null {
  if (data.type !== "trustline") return null;
  const t = data.trustLine;
  return { balance: BigInt(t.balance), limit: BigInt(t.limit), authorized: (t.flags & 1) === 1 };
}

/** The operation that adds a trustline (default limit: the maximum). */
export function changeTrustOp(code: string, issuer: string): xdr.Operation {
  return Operation.changeTrust({ asset: new Asset(code, issuer) });
}
