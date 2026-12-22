import { describe, expect, it } from "vitest";

import { agreementOf } from "../src/checker/check.js";
import { evaluate } from "../src/checker/evaluate.js";
import type { TransferState } from "../src/checker/state.js";
import fixture from "./fixtures/checker-cases.json" with { type: "json" };

interface Case {
  name: string;
  state: TransferState;
  expected: { ok: true } | { ok: false; code: number };
}

const cases = fixture.cases as unknown as Case[];

/**
 * Each case was produced by running the real contracts in the Rust
 * integration tests: the state was read, the operation executed, and the
 * contract's actual result recorded. The evaluator must reach the same result
 * from the state alone.
 */
describe("checker case table (results from real contract execution)", () => {
  it("covers every refusal the spec lists", () => {
    const codes = new Set(cases.flatMap((c) => (c.expected.ok ? [] : [c.expected.code])));
    // paused, frozen, partial freeze, identity missing, expired/untrusted proof,
    // country allow/restrict, allowlist, lock-up, balance limit, time limit,
    // module unbound, books not preset, supply limit
    for (const code of [1000, 302, 303, 321, 304, 386, 387, 388, 399, 393, 383, 398, 392, 394]) expect(codes).toContain(code);
  });

  for (const c of cases) {
    it(c.name, () => {
      const report = evaluate(c.state);
      const unknownModules = c.state.modules.filter((m) => m.kind === "unknown");
      if (unknownModules.length) {
        // Never reported as passed: the checker says it cannot tell.
        for (const m of unknownModules) {
          expect(report.checks.find((x) => x.module === m.address)?.status).toBe("unknown");
        }
        expect(report.prediction.result === "pass").toBe(false);
        return;
      }
      if (c.expected.ok) {
        expect(report.checks.filter((x) => x.status === "fail")).toEqual([]);
        expect(report.prediction).toEqual({ result: "pass" });
      } else {
        expect(report.prediction.result).toBe("fail");
        if (report.prediction.result === "fail") {
          expect(report.prediction.code).toBe(c.expected.code);
          expect(report.prediction.check.detail.length).toBeGreaterThan(10);
          expect(report.prediction.check.fix?.length ?? 0).toBeGreaterThan(5);
        }
      }
    });
  }
});

describe("explanation versus simulation", () => {
  const passing = cases.find((c) => c.name === "transfer passes every rule")!.state;
  const refused = cases.find((c) => c.name === "recipient country is not allowed")!.state;
  const unknown = cases.find((c) => c.name === "an unknown module is registered")!.state;
  const ok = { ok: true, code: null, message: "" };
  const fail = (code: number | null) => ({ ok: false, code, message: "" });

  it("agrees when both pass or both fail with the same code", () => {
    expect(agreementOf(evaluate(passing), ok)).toBe("agree");
    expect(agreementOf(evaluate(refused), fail(386))).toBe("agree");
  });

  it("flags disagreement instead of hiding it", () => {
    expect(agreementOf(evaluate(passing), fail(363))).toBe("disagree");
    expect(agreementOf(evaluate(refused), ok)).toBe("disagree");
    expect(agreementOf(evaluate(refused), fail(387))).toBe("disagree");
    expect(agreementOf(evaluate(refused), fail(null))).toBe("disagree");
  });

  it("leaves the decision to the simulation when a module is unknown", () => {
    expect(agreementOf(evaluate(unknown), ok)).toBe("undecided");
    expect(agreementOf(evaluate(unknown), fail(386))).toBe("undecided");
  });

  it("reports every failing rule, not only the first", () => {
    const both = structuredClone(refused);
    both.paused = true;
    const r = evaluate(both);
    expect(r.prediction.result === "fail" && r.prediction.code).toBe(1000);
    expect(r.checks.filter((c) => c.status === "fail").map((c) => c.code)).toEqual([1000, 386]);
  });
});
