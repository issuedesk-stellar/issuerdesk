import { toOperation, tokenCalls } from "../calls.js";
import type { ChainClient } from "../chain.js";
import { discoverToken, type TokenDiscovery } from "../discovery.js";
import { errorInfo } from "../errors.js";
import { evaluate, type CheckReport } from "./evaluate.js";
import { readTransferState, type TransferQuery } from "./reader.js";
import type { TransferState } from "./state.js";

export interface SimulationOutcome {
  ok: boolean;
  /** Contract error code when the simulation failed with one. */
  code: number | null;
  /** Plain meaning of the code, or the raw error when there is no code. */
  message: string;
}

export type Agreement =
  /** The explanation and the network agree. */
  | "agree"
  /** The explanation could not decide (an unknown module); the simulation decides. */
  | "undecided"
  /** The explanation and the network disagree; the explanation may be incomplete. */
  | "disagree";

export interface TransferCheck {
  query: TransferQuery;
  state: TransferState;
  report: CheckReport;
  simulation: SimulationOutcome;
  agreement: Agreement;
  /** The final answer. Always the simulation's. */
  allowed: boolean;
}

/**
 * Explains whether a transfer or mint would go through. Reads the state and
 * evaluates each rule, then simulates the real operation on the network. The
 * simulation is the final answer; when it disagrees with the explanation, the
 * result says so instead of hiding either.
 */
export async function checkTransfer(
  chain: ChainClient,
  query: TransferQuery & { operator?: string },
  discovery?: TokenDiscovery,
): Promise<TransferCheck> {
  if (query.amount <= 0n) throw new Error("Enter an amount above zero.");
  const d = discovery ?? (await discoverToken(chain, query.token));
  const state = await readTransferState(chain, query, d);
  const report = evaluate(state);
  const simulation = await simulate(chain, query, d);
  return { query, state, report, simulation, agreement: agreementOf(report, simulation), allowed: simulation.ok };
}

async function simulate(chain: ChainClient, q: TransferQuery & { operator?: string }, d: TokenDiscovery): Promise<SimulationOutcome> {
  const op =
    q.operation === "transfer"
      ? tokenCalls.transfer(q.token, q.from!, q.to, q.amount)
      : tokenCalls.mint(q.token, q.to, q.amount, q.operator ?? d.token?.admin ?? q.to);
  const source = q.operation === "transfer" ? q.from! : (q.operator ?? d.token?.admin ?? q.to);
  const res = await chain.simulate(source, toOperation(op));
  if (res.ok) return { ok: true, code: null, message: "The network accepts this operation." };
  if (res.code !== null) {
    const info = errorInfo(res.code);
    return { ok: false, code: res.code, message: `${info.name} (${res.code}): ${info.meaning}` };
  }
  return { ok: false, code: null, message: res.message };
}

export function agreementOf(report: CheckReport, sim: SimulationOutcome): Agreement {
  const p = report.prediction;
  if (p.result === "unknown") return "undecided";
  if (p.result === "pass") return sim.ok ? "agree" : "disagree";
  return !sim.ok && sim.code === p.code ? "agree" : "disagree";
}
