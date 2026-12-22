import { describe, expect, it } from "vitest";

import { withRetry } from "../src/chain.js";

describe("RPC retry", () => {
  it("retries temporary failures such as a full preflight queue", async () => {
    let n = 0;
    const v = await withRetry(async () => {
      if (++n < 3) throw new Error("Unknown Error: preflight queue full; retry later");
      return "ok";
    }, 5, 1);
    expect(v).toBe("ok");
    expect(n).toBe(3);
  });

  it("throws other errors at once", async () => {
    let n = 0;
    await expect(
      withRetry(async () => {
        n++;
        throw new Error("HostError: Error(Contract, #386)");
      }, 5, 1),
    ).rejects.toThrow("#386");
    expect(n).toBe(1);
  });

  it("gives up after the last attempt", async () => {
    let n = 0;
    await expect(withRetry(async () => { n++; throw new Error("503 Service Unavailable"); }, 3, 1)).rejects.toThrow("503");
    expect(n).toBe(3);
  });
});
