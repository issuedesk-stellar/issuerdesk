"use client";

import { checkTransfer, isWalletAddress, parseAmount, type CheckItem, type TransferCheck } from "@issuerdesk/sdk";
import { useId, useState } from "react";

import { Address } from "@/components/address";
import { Badge, Button, Card, Field, Input, Notice, Select } from "@/components/ui";
import { chain, demoDeployment, isDemoToken } from "@/lib/config";
import { useToken } from "@/lib/token";
import { explainError } from "@/lib/tx";
import { useWallet } from "@/lib/wallet";

const STATUS = {
  pass: ["green", "Pass"],
  fail: ["red", "Fails"],
  unknown: ["amber", "Unknown"],
  skipped: ["slate", "Not evaluated"],
} as const;

export default function CheckPage() {
  const { id, discovery } = useToken();
  const d = discovery.data!;
  const { address } = useWallet();
  const fid = useId();
  const [operation, setOperation] = useState<"transfer" | "mint">("transfer");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TransferCheck | null>(null);

  const demo = isDemoToken(id) ? (demoDeployment?.demoInvestors ?? []) : [];

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    const f = (from || address || "").trim();
    if (operation === "transfer" && !isWalletAddress(f)) return setError("Enter the sender's wallet (G... or C...), or connect a wallet.");
    if (!isWalletAddress(to.trim())) return setError("Enter the recipient's wallet (G... or C...).");
    let units: bigint;
    try {
      units = parseAmount(amount, d.token!.decimals);
      if (units <= 0n) throw new Error("Enter an amount above zero.");
    } catch (x) {
      return setError(x instanceof Error ? x.message : "Enter an amount.");
    }
    setBusy(true);
    try {
      const r = await checkTransfer(
        chain(),
        {
          operation,
          token: d.token!.address,
          ...(operation === "transfer" ? { from: f } : {}),
          to: to.trim(),
          amount: units,
          ...(operation === "mint" && address ? { operator: address } : {}),
        },
        d,
      );
      setResult(r);
    } catch (x) {
      setError(explainError(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <Card title="Would this go through?">
        <form onSubmit={run} className="space-y-3" noValidate>
          <p className="text-sm text-slate-700">
            IssuerDesk reads every value the token, identity verifier and rule modules look at, explains each check, and then simulates the real operation on the network. The
            simulation is the final answer. Nothing is signed or sent.
          </p>
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <Field htmlFor={`${fid}-op`} label="Operation">
              <Select id={`${fid}-op`} value={operation} onChange={(e) => setOperation(e.target.value as "transfer" | "mint")}>
                <option value="transfer">Transfer</option>
                <option value="mint">Mint</option>
              </Select>
            </Field>
            {operation === "transfer" ? (
              <Field htmlFor={`${fid}-from`} label="From" hint={address && !from ? "Empty uses your connected wallet." : undefined}>
                <Input id={`${fid}-from`} value={from} onChange={(e) => setFrom(e.target.value)} placeholder={address ?? "G..."} className="mono" spellCheck={false} data-testid="check-from" />
              </Field>
            ) : (
              <p className="self-end pb-2 text-xs text-slate-600">The mint is simulated as {address ? "your connected wallet" : "the token admin"}.</p>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
            <Field htmlFor={`${fid}-to`} label="To">
              <Input id={`${fid}-to`} value={to} onChange={(e) => setTo(e.target.value)} placeholder="G..." className="mono" spellCheck={false} data-testid="check-to" />
            </Field>
            <Field htmlFor={`${fid}-amount`} label={`Amount (${d.token!.symbol})`}>
              <Input id={`${fid}-amount`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} data-testid="check-amount" />
            </Field>
          </div>
          {demo.length > 0 && (
            <div className="text-xs text-slate-700">
              <p className="mb-1">Demo wallets (made-up data):</p>
              <ul className="flex flex-wrap gap-2">
                {demo.map((inv) => (
                  <li key={inv.wallet} className="flex items-center gap-1 rounded border border-slate-200 px-2 py-1">
                    {inv.label.replace(" (made-up data)", "")}, {inv.countryName}
                    <button type="button" className="text-brand-700 underline" onClick={() => setFrom(inv.wallet)}>
                      from
                    </button>
                    <button type="button" className="text-brand-700 underline" onClick={() => setTo(inv.wallet)}>
                      to
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <Button type="submit" busy={busy} data-testid="check-submit">
            {busy ? "Reading and simulating…" : "Check"}
          </Button>
        </form>
      </Card>

      {result && <CheckResult r={result} />}
    </div>
  );
}

function CheckResult({ r }: { r: TransferCheck }) {
  return (
    <div className="space-y-4" data-testid="check-result">
      <div className={`rounded-lg border p-4 ${r.allowed ? "border-green-300 bg-green-50" : "border-red-300 bg-red-50"}`} role="status">
        <p className="text-lg font-semibold" data-testid="check-verdict">
          {r.allowed ? "It would go through." : "It would be refused."}
        </p>
        <p className="text-sm">Network simulation: {r.simulation.message}</p>
        {r.agreement === "disagree" && (
          <p className="mt-2 text-sm font-medium" data-testid="check-disagree">
            The simulation disagrees with the explanation below. The simulation is the real answer; the explanation may be incomplete.
          </p>
        )}
        {r.agreement === "undecided" && <p className="mt-2 text-sm">A rule module IssuerDesk does not know is registered, so only the simulation can decide.</p>}
      </div>
      {!r.allowed && r.report.prediction.result === "fail" && r.agreement === "agree" && r.report.prediction.check.fix && (
        <Notice>
          <strong>Suggested fix:</strong> {r.report.prediction.check.fix}
        </Notice>
      )}
      <Card title="Every check, in the order the contracts run them">
        <ol className="space-y-2">
          {r.report.checks.map((c) => (
            <CheckRow key={c.id} c={c} />
          ))}
        </ol>
        <p className="mt-3 text-xs text-slate-600">Read at ledger {r.state.ledger.sequence}. The real operation runs in a later ledger, so time-based rules can change in between.</p>
      </Card>
    </div>
  );
}

function CheckRow({ c }: { c: CheckItem }) {
  const [tone, label] = STATUS[c.status];
  return (
    <li className="rounded-md border border-slate-200 p-3 text-sm" data-testid={`check-${c.id}`} data-status={c.status}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={tone}>{label}</Badge>
        <span className="font-medium">{c.label}</span>
        {c.code && c.status === "fail" && <span className="text-xs text-slate-600">error {c.code}</span>}
      </div>
      <p className="mt-1 text-slate-700">{c.detail}</p>
      {c.status === "fail" && c.fix && <p className="mt-1 text-slate-700">Fix: {c.fix}</p>}
      {c.module && (
        <p className="mt-1">
          <Address value={c.module} />
        </p>
      )}
    </li>
  );
}
