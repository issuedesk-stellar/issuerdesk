import { nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";

import { cursorLedger, decodeEvent, filterLog, logToCsv, mergeLog, type RawEvent } from "../src/events.js";

const A = "GBASIQDKMEUV5KJMEM4XAJEATJQ5XM3M6UE7NRJAXYSWTKLTGVLSAAUB";
const B = "GATNMJVRTIUGON5QZEEMCNQKLVB72WAHMA3ESXDRRYGNE2VHRAOPC2QI";
const TOKEN = "CCH2BYEAWHFPKK2KPC7MKORQATV5UX54F57CASC3C4FSKXUEVUDDU75S";

const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const addr = (s: string) => nativeToScVal(s, { type: "address" });
let n = 0;
const raw = (topic: xdr.ScVal[], value: xdr.ScVal, ledger = 100): RawEvent => ({
  id: `${String(ledger).padStart(19, "0")}-${String(++n).padStart(10, "0")}`,
  ledger,
  closedAt: "2026-12-22T00:00:00Z",
  txHash: "ab".repeat(32),
  contract: TOKEN,
  topic,
  value,
});

describe("event log", () => {
  it("describes token events in plain words and lists the parties", () => {
    const mint = decodeEvent(raw([sym("mint"), addr(A)], nativeToScVal({ amount: 10_000_000_000n }, { type: { amount: ["symbol", "i128"] } })), "token");
    expect(mint.summary).toBe("Minted 1,000 to GBAS…AAUB.");
    expect(mint.category).toBe("tokens");
    expect(mint.parties).toEqual([A]);

    const transfer = decodeEvent(raw([sym("transfer"), addr(A), addr(B)], nativeToScVal(1_000_000_000n, { type: "i128" })), "token");
    expect(transfer.summary).toBe("Transferred 100 from GBAS…AAUB to GATN…C2QI.");
    expect(transfer.parties).toEqual([A, B]);

    const frozen = decodeEvent(raw([sym("address_frozen"), addr(B), xdr.ScVal.scvBool(true)], xdr.ScVal.scvVoid()), "token");
    expect(frozen.summary).toBe("Froze wallet GATN…C2QI.");
    expect(frozen.category).toBe("freeze");
  });

  it("names rule changes after the module", () => {
    const e = decodeEvent(raw([sym("country_allowed"), addr(TOKEN)], nativeToScVal({ country: 76 }, { type: { country: ["symbol", "u32"] } })), "country_allow");
    expect(e.summary).toBe("Country allow list: allowed country 76.");
    expect(e.category).toBe("rules");
  });

  it("keeps unknown events instead of dropping them", () => {
    const e = decodeEvent(raw([sym("something_new")], xdr.ScVal.scvVoid()), "token");
    expect(e.category).toBe("other");
    expect(e.summary).toBe("something new on the token.");
  });

  it("filters by category, party, ledger and text", () => {
    const events = [
      decodeEvent(raw([sym("transfer"), addr(A), addr(B)], nativeToScVal(1n, { type: "i128" }), 10), "token"),
      decodeEvent(raw([sym("address_frozen"), addr(B), xdr.ScVal.scvBool(true)], xdr.ScVal.scvVoid(), 20), "token"),
    ];
    expect(filterLog(events, { categories: ["freeze"] }).map((e) => e.name)).toEqual(["address_frozen"]);
    expect(filterLog(events, { party: A }).map((e) => e.name)).toEqual(["transfer"]);
    expect(filterLog(events, { fromLedger: 15 }).map((e) => e.ledger)).toEqual([20]);
    expect(filterLog(events, { text: "froze" })).toHaveLength(1);
  });

  it("exports CSV with every cell quoted and spreadsheet formulas neutralised", () => {
    const e = decodeEvent(raw([sym("transfer"), addr(A), addr(B)], nativeToScVal(1n, { type: "i128" })), "token");
    const csv = logToCsv([{ ...e, summary: '=HYPERLINK("x") "quoted"' }]);
    const [header, row] = csv.trimEnd().split("\r\n");
    expect(header).toBe("ledger,closed_at,category,event,summary,source,contract,parties,tx_hash,topics,data");
    expect(row).toContain(`"'=HYPERLINK(""x"") ""quoted"""`);
    expect(logToCsv([])).toBe(`${header}\r\n`);
  });

  it("adds private notes only when asked", () => {
    const e = { ...decodeEvent(raw([sym("mint"), addr(A)], xdr.ScVal.scvVoid()), "token"), txHash: "ab".repeat(32) };
    const [header, row] = logToCsv([e], { [e.txHash]: "Subscription round 1" }).trimEnd().split("\r\n");
    expect(header!.endsWith(",note")).toBe(true);
    expect(row!.endsWith('"Subscription round 1"')).toBe(true);
    expect(logToCsv([e]).includes("Subscription")).toBe(false);
  });

  it("merges saved and new events without duplicates, in order", () => {
    const a = decodeEvent(raw([sym("mint"), addr(A)], xdr.ScVal.scvVoid(), 1), "token");
    const b = decodeEvent(raw([sym("mint"), addr(B)], xdr.ScVal.scvVoid(), 2), "token");
    expect(mergeLog([b], [a, b]).map((e) => e.id)).toEqual([a.id, b.id]);
  });

  it("reads the ledger from an RPC cursor", () => {
    expect(cursorLedger(`${(6379061n << 32n).toString().padStart(19, "0")}-0000000003`)).toBe(6379061);
  });
});
