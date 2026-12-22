import type { LogEvent } from "@issuerdesk/sdk";
import { describe, expect, it } from "vitest";

import { investorsFromLog } from "./investors";

let n = 0;
const ev = (name: string, topics: string[], ledger: number): LogEvent => ({
  id: `${String(ledger).padStart(12, "0")}-${++n}`,
  ledger,
  closedAt: "",
  txHash: "",
  contract: "C",
  source: "identity_registry",
  name,
  category: "identity",
  summary: "",
  parties: topics,
  topics,
  data: {},
});

describe("investors from registry events", () => {
  it("follows registration, recovery and removal", () => {
    const list = investorsFromLog([
      ev("identity_stored", ["GA", "C1"], 1),
      ev("identity_stored", ["GB", "C2"], 2),
      ev("identity_stored", ["GC", "C3"], 3),
      ev("identity_recovered", ["GB", "GB2"], 4),
      ev("identity_unstored", ["GC", "C3"], 5),
    ]);
    expect(list).toEqual([
      { wallet: "GA", identity: "C1", since: 1 },
      { wallet: "GB2", identity: "C2", since: 4, recoveredFrom: "GB" },
    ]);
  });
});
