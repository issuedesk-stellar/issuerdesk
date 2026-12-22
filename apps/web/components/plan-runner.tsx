"use client";

import { runPlan, type PlannedStep, type RunEvent } from "@issuerdesk/sdk";
import { useRef, useState } from "react";

import { chain } from "@/lib/config";
import { explainError } from "@/lib/tx";
import { browserWasm } from "@/lib/wasm";
import { useWallet } from "@/lib/wallet";

import { TxLink } from "./address";
import { Badge, Button, Notice } from "./ui";

type Status = "pending" | "checking" | "submitting" | "done" | "skipped" | "failed";

/**
 * Lists every transaction before signing, then runs them one by one. Each step
 * is checked on-chain first, so running again after a failure or a refresh
 * continues where it stopped and never repeats a finished step.
 */
export function PlanRunner({
  steps,
  startLabel = "Sign and run",
  onComplete,
  onTx,
}: {
  steps: PlannedStep[];
  startLabel?: string;
  onComplete?: () => void;
  onTx?: (key: string, hash: string) => void;
}) {
  const { signer } = useWallet();
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [complete, setComplete] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const run = async () => {
    if (!signer) return;
    setRunning(true);
    setError(null);
    abort.current = new AbortController();
    const on = (e: RunEvent) => {
      const map: Record<RunEvent["type"], Status> = { check: "checking", skip: "skipped", submit: "submitting", done: "done", fail: "failed" };
      setStatus((s) => ({ ...s, [e.step.key]: map[e.type] }));
      if (e.type === "done") {
        setHashes((h) => ({ ...h, [e.step.key]: e.tx.hash }));
        onTx?.(e.step.key, e.tx.hash);
      }
    };
    try {
      const summary = await runPlan(chain(), signer, steps, { wasm: browserWasm, onEvent: on, signal: abort.current.signal });
      if (summary.complete) {
        setComplete(true);
        onComplete?.();
      }
    } catch (e) {
      setError(`${explainError(e)} Nothing finished is lost: run again to continue from this step.`);
    } finally {
      setRunning(false);
    }
  };

  const doneCount = steps.filter((s) => status[s.key] === "done" || status[s.key] === "skipped").length;

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-700" aria-live="polite">
        {steps.length} transaction{steps.length === 1 ? "" : "s"}, one contract call each. {running || doneCount ? `${doneCount} of ${steps.length} done.` : "Your wallet asks you to sign each one."}
      </p>
      <div className="h-2 overflow-hidden rounded bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount} aria-label="Progress">
        <div className="h-full bg-brand-600 transition-all" style={{ width: `${(doneCount / Math.max(steps.length, 1)) * 100}%` }} />
      </div>
      <ol className="max-h-96 space-y-1.5 overflow-y-auto rounded-md border border-slate-200 p-2 text-sm" data-testid="plan-steps">
        {steps.map((s, i) => {
          const st = status[s.key] ?? "pending";
          return (
            <li key={s.key} className="flex flex-wrap items-start gap-2 rounded px-1 py-1" data-status={st}>
              <span className="w-6 shrink-0 text-right text-slate-500">{i + 1}.</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{s.title}</span>
                <span className="block text-xs text-slate-600">{s.detail}</span>
              </span>
              <StepBadge status={st} />
              {hashes[s.key] && <TxLink hash={hashes[s.key]!} />}
            </li>
          );
        })}
      </ol>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-800">
          {error}
        </p>
      )}
      {complete ? (
        <Notice>All steps are done.</Notice>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void run()} busy={running} disabled={!signer} data-testid="plan-run">
            {doneCount > 0 || error ? "Continue" : startLabel}
          </Button>
          {running && (
            <Button variant="secondary" onClick={() => abort.current?.abort()}>
              Stop after this step
            </Button>
          )}
          {!signer && <span className="self-center text-sm text-slate-600">Connect a wallet to sign.</span>}
        </div>
      )}
    </div>
  );
}

function StepBadge({ status }: { status: Status }) {
  switch (status) {
    case "done":
      return <Badge tone="green">Done</Badge>;
    case "skipped":
      return <Badge tone="green">Already done</Badge>;
    case "checking":
      return <Badge tone="blue">Checking</Badge>;
    case "submitting":
      return <Badge tone="blue">Signing / sending</Badge>;
    case "failed":
      return <Badge tone="red">Failed</Badge>;
    default:
      return <Badge>Waiting</Badge>;
  }
}
