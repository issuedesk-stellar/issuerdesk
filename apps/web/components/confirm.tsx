"use client";

import type { Signer, TxResult } from "@issuerdesk/sdk";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { explainError } from "@/lib/tx";
import { useWallet } from "@/lib/wallet";

import { TxLink } from "./address";
import { Button, Field, Input, Notice } from "./ui";

export interface ConfirmSpec {
  title: string;
  /** What will happen, in plain words, shown before signing. */
  summary: ReactNode;
  /** The role the action needs. */
  requirement?: ReactNode;
  /** Dangerous actions: the user must type this value (usually an address) again. */
  typeToConfirm?: { value: string; label: string };
  /** Ask for a reason, kept only in this browser. */
  askReason?: boolean;
  danger?: boolean;
  confirmLabel?: string;
  /**
   * Runs before signing, as the connected wallet (normally a network
   * simulation of the real call). A refusal blocks the sign button.
   */
  precheck?: (address: string) => Promise<Precheck>;
  /** Runs the transaction(s). Receives the reason. */
  run: (signer: Signer, reason: string) => Promise<TxResult | TxResult[] | void>;
  onDone?: (result: TxResult[], reason: string) => void;
}

export interface Precheck {
  ok: boolean;
  message: string;
  /** Extra explanation, such as the failing check and its fix. */
  detail?: ReactNode;
}

/** A dialog that summarises an action, checks what the spec requires, then signs. */
export function ConfirmDialog({ spec, onClose }: { spec: ConfirmSpec; onClose: () => void }) {
  const { signer, address } = useWallet();
  const [pre, setPre] = useState<Precheck | null>(null);
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<TxResult[] | null>(null);
  const id = useId();
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    dialog.current?.querySelector<HTMLElement>("input, textarea, button")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  useEffect(() => {
    if (!spec.precheck || !address) return;
    let live = true;
    spec.precheck(address).then(
      (r) => live && setPre(r),
      (e: unknown) => live && setPre({ ok: false, message: explainError(e) }),
    );
    return () => {
      live = false;
    };
  }, [spec, address]);
  const preOk = !spec.precheck || (pre?.ok ?? false);

  const typedOk = !spec.typeToConfirm || typed.trim() === spec.typeToConfirm.value;
  const reasonOk = !spec.askReason || reason.trim().length >= 3;

  const confirm = async () => {
    if (!signer) return;
    setBusy(true);
    setError(null);
    try {
      const r = await spec.run(signer, reason.trim());
      const list = r ? (Array.isArray(r) ? r : [r]) : [];
      setDone(list);
      spec.onDone?.(list, reason.trim());
    } catch (e) {
      setError(explainError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/40 p-2 sm:items-center sm:p-4">
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} className="max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-lg bg-white p-5 shadow-xl">
        <h2 id={`${id}-title`} className="text-lg font-semibold">
          {spec.title}
        </h2>
        <div className="space-y-2 text-sm text-slate-800">{spec.summary}</div>
        {spec.requirement && <div>{spec.requirement}</div>}
        {done ? (
          <div className="space-y-3">
            <Notice>
              Done.{" "}
              {done.map((t) => (
                <span key={t.hash} className="mr-2">
                  Transaction <TxLink hash={t.hash} />
                </span>
              ))}
            </Notice>
            <Button onClick={onClose} className="w-full">
              Close
            </Button>
          </div>
        ) : (
          <>
            {spec.typeToConfirm && (
              <Field htmlFor={`${id}-typed`} label={spec.typeToConfirm.label} hint="Type it exactly; this protects against acting on the wrong wallet.">
                <Input id={`${id}-typed`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} className="mono" data-testid="confirm-typed" />
              </Field>
            )}
            {spec.askReason && (
              <Field htmlFor={`${id}-reason`} label="Reason" hint="Kept only in this browser, next to the transaction in the log. It is not sent to the network. Do not include personal data.">
                <Input id={`${id}-reason`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} data-testid="confirm-reason" />
              </Field>
            )}
            {!signer && <Notice tone="warn">Connect a wallet to sign.</Notice>}
            {spec.precheck && signer && (
              <div className={`rounded-md p-2 text-sm ${pre === null ? "bg-slate-50" : pre.ok ? "bg-green-50 text-green-900" : "bg-red-50 text-red-900"}`} role="status" data-testid="confirm-precheck">
                {pre === null ? "Simulating on the network…" : pre.ok ? `Simulation: ${pre.message}` : `Would be refused: ${pre.message}`}
                {pre?.detail}
              </div>
            )}
            {error && (
              <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-800">
                {error}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
              <Button variant={spec.danger ? "danger" : "primary"} onClick={() => void confirm()} disabled={!signer || !typedOk || !reasonOk || !preOk} busy={busy} data-testid="confirm-submit">
                {busy ? "Waiting for signature and network…" : (spec.confirmLabel ?? "Sign and send")}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Small helper: a dialog driven by state. */
export function useConfirm() {
  const [spec, setSpec] = useState<ConfirmSpec | null>(null);
  const node = spec ? <ConfirmDialog spec={spec} onClose={() => setSpec(null)} /> : null;
  return { open: setSpec, node };
}
