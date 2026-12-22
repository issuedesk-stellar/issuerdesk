"use client";

import { explorerLink, isContractId, shortAddress } from "@issuerdesk/sdk";
import { useState } from "react";

import { demoLabel, network } from "@/lib/config";

/** A shortened address with copy and explorer links. Shows a demo label for demo wallets. */
export function Address({ value, full, label }: { value: string; full?: boolean; label?: string }) {
  const [copied, setCopied] = useState(false);
  const demo = demoLabel(value);
  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 align-middle">
      <span className="mono text-sm" title={value}>
        {full ? value : shortAddress(value, 6)}
      </span>
      {(label || demo) && <span className="text-xs text-slate-600">({label ?? demo})</span>}
      <button type="button" onClick={copy} className="rounded px-1 text-xs text-brand-700 hover:bg-brand-50" aria-label={`Copy ${value}`}>
        {copied ? "Copied" : "Copy"}
      </button>
      {network.explorerUrl && (
        <a
          href={explorerLink(network, isContractId(value) ? "contract" : "account", value) ?? undefined}
          target="_blank"
          rel="noreferrer noopener"
          className="rounded px-1 text-xs text-brand-700 hover:bg-brand-50"
          aria-label={`Open ${value} in the explorer`}
        >
          Explorer
        </a>
      )}
    </span>
  );
}

export function TxLink({ hash }: { hash: string }) {
  if (!network.explorerUrl) return <span className="mono text-xs">{hash.slice(0, 12)}…</span>;
  return (
    <a href={explorerLink(network, "tx", hash) ?? undefined} target="_blank" rel="noreferrer noopener" className="mono text-xs text-brand-700 underline">
      {hash.slice(0, 12)}…
    </a>
  );
}
