import { Keypair, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";

import { LOCAL, TESTNET, TESTNET_USDC, changeTrustOp, decodeTrustline, trustlineKey, usdcFor } from "../src/index.js";

describe("USDC trustline helpers", () => {
  const account = Keypair.random().publicKey();

  it("builds a trustline key for the account and asset", () => {
    const key = trustlineKey(account, TESTNET_USDC.code, TESTNET_USDC.issuer);
    const back = xdr.LedgerKey.fromXDR(key.toXDR());
    expect(back.toXDR("base64")).toBe(key.toXDR("base64"));
    expect(back.type).toBe("trustline");
  });

  it("returns null for ledger entries that are not trustlines", () => {
    const acct = xdr.LedgerEntryData.fromXDR(
      xdr.LedgerEntryData.account(
        new xdr.AccountEntry({
          accountId: Keypair.fromPublicKey(account).xdrAccountId(),
          balance: 0n,
          seqNum: 0n,
          numSubEntries: 0,
          inflationDest: null,
          flags: 0,
          homeDomain: "",
          thresholds: new Uint8Array([1, 0, 0, 0]),
          signers: [],
          ext: xdr.AccountEntryExt.fromXdrObject({ v: 0 } as never),
        } as never),
      ).toXDR(),
    );
    expect(decodeTrustline(acct)).toBeNull();
  });

  it("makes a change-trust operation for the asset", () => {
    const op = changeTrustOp(TESTNET_USDC.code, TESTNET_USDC.issuer);
    expect(op.body.type).toBe("changeTrust");
  });

  it("has USDC on testnet only", () => {
    expect(usdcFor(TESTNET)?.contract).toBe("CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA");
    expect(usdcFor(LOCAL)).toBeNull();
  });
});
