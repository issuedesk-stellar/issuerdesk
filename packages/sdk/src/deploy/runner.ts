import type { ChainClient, TxResult } from "../chain.js";
import type { Signer } from "../signer.js";
import type { PlannedStep, WasmSource } from "./steps.js";

export type StepStatus = "pending" | "checking" | "done" | "skipped" | "submitting" | "failed";

export type RunEvent =
  | { type: "check"; index: number; step: PlannedStep }
  | { type: "skip"; index: number; step: PlannedStep }
  | { type: "submit"; index: number; step: PlannedStep }
  | { type: "done"; index: number; step: PlannedStep; tx: TxResult }
  | { type: "fail"; index: number; step: PlannedStep; error: Error };

export interface RunOptions {
  wasm: WasmSource;
  onEvent?: (event: RunEvent) => void;
  /** Stops before the next step when aborted. A step already submitted still completes. */
  signal?: AbortSignal;
}

export interface RunSummary {
  executed: { key: string; hash: string }[];
  skipped: string[];
  complete: boolean;
}

/**
 * Executes a plan from wherever the chain currently is. Every step is checked
 * on-chain first and skipped if already done, so the runner can be started
 * again after a refresh, a crash or a failed transaction, and never repeats a
 * finished step. If a submission fails, the step is checked again: a
 * transaction that landed although its confirmation was lost counts as done.
 */
export async function runPlan(
  chain: ChainClient,
  signer: Signer,
  steps: PlannedStep[],
  options: RunOptions,
): Promise<RunSummary> {
  const summary: RunSummary = { executed: [], skipped: [], complete: false };
  for (let index = 0; index < steps.length; index++) {
    const step = steps[index]!;
    if (options.signal?.aborted) return summary;
    options.onEvent?.({ type: "check", index, step });
    if (await step.isDone(chain)) {
      summary.skipped.push(step.key);
      options.onEvent?.({ type: "skip", index, step });
      continue;
    }
    options.onEvent?.({ type: "submit", index, step });
    try {
      const op = await step.operation(options.wasm);
      const tx = await chain.submit(signer, op);
      summary.executed.push({ key: step.key, hash: tx.hash });
      options.onEvent?.({ type: "done", index, step, tx });
    } catch (err) {
      if (await step.isDone(chain)) {
        summary.skipped.push(step.key);
        options.onEvent?.({ type: "skip", index, step });
        continue;
      }
      const error = err instanceof Error ? err : new Error(String(err));
      options.onEvent?.({ type: "fail", index, step, error });
      throw error;
    }
  }
  summary.complete = true;
  return summary;
}

/** Reads the status of every step without sending anything. */
export async function planStatus(chain: ChainClient, steps: PlannedStep[]): Promise<boolean[]> {
  const out: boolean[] = [];
  for (const step of steps) out.push(await step.isDone(chain));
  return out;
}
