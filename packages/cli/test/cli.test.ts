import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ttlBatches } from "../src/commands/extend-ttl.js";
import { openKeyStore } from "../src/keys.js";
import { toJson } from "../src/output.js";

describe("extend-ttl batching", () => {
  it("puts contracts 20 per transaction and code entries 2 per transaction", () => {
    const contracts = Array.from({ length: 23 }, (_, i) => `C${i}`);
    const codes = ["a", "b", "c", "d", "e"];
    const batches = ttlBatches(contracts, codes);
    expect(batches.map(([c, h]) => [c.length, h.length])).toEqual([
      [20, 0],
      [3, 0],
      [0, 2],
      [0, 2],
      [0, 1],
    ]);
    expect(batches.flatMap(([c]) => c)).toEqual(contracts);
    expect(batches.flatMap(([, h]) => h)).toEqual(codes);
  });

  it("sends nothing when there is nothing to extend", () => {
    expect(ttlBatches([], [])).toEqual([]);
  });
});

describe("local key store", () => {
  it("creates a key once, keeps it, and writes the file readable by the owner only", () => {
    const root = mkdtempSync(join(tmpdir(), "issuerdesk-cli-"));
    const store = openKeyStore(root, "local");
    expect(store.has("deployer")).toBe(false);
    const first = store.get("deployer");
    expect(openKeyStore(root, "local").get("deployer").publicKey()).toBe(first.publicKey());
    expect(statSync(store.path).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(store.path, "utf8"))).toHaveProperty("deployer");
  });
});

describe("JSON output", () => {
  it("prints bigints as strings and bytes as hex", () => {
    expect(JSON.parse(toJson({ amount: 10n ** 20n, key: new Uint8Array([1, 255]) }))).toEqual({ amount: "100000000000000000000", key: "01ff" });
  });
});
