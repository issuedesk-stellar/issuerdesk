"use client";

import { filterLog, isWalletAddress, logToCsv, type EventCategory, type LogEvent, type LogFile } from "@issuerdesk/sdk";
import { useId, useMemo, useState, useSyncExternalStore } from "react";

import { Address, TxLink } from "@/components/address";
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Notice } from "@/components/ui";
import { network } from "@/lib/config";
import { downloadText } from "@/lib/download";
import { readJournal } from "@/lib/journal";
import { useTokenLog } from "@/lib/log";
import { useToken } from "@/lib/token";

const CATEGORIES: [EventCategory, string][] = [
  ["tokens", "Mints, burns, transfers"],
  ["freeze", "Freezes"],
  ["recovery", "Recovery"],
  ["identity", "Identities"],
  ["proofs", "Proofs and issuers"],
  ["rules", "Rules"],
  ["roles", "Roles"],
  ["setup", "Setup and links"],
  ["other", "Other"],
];

const PAGE = 50;

/** Private notes from this browser, by transaction hash. */
function useNotes(token: string): Record<string, string> {
  const raw = useSyncExternalStore(
    (cb) => {
      window.addEventListener("storage", cb);
      return () => window.removeEventListener("storage", cb);
    },
    () => JSON.stringify(readJournal(token)),
    () => "[]",
  );
  return useMemo(() => {
    const out: Record<string, string> = {};
    for (const e of JSON.parse(raw) as { txHash: string; reason: string }[]) if (e.reason) out[e.txHash] = e.reason;
    return out;
  }, [raw]);
}

function dateOf(e: LogEvent | undefined): string | null {
  return e?.closedAt ? new Date(e.closedAt).toISOString().slice(0, 10) : null;
}

export default function LogPage() {
  const { discovery } = useToken();
  const d = discovery.data!;
  const t = d.token!;
  const log = useTokenLog(d);
  const notes = useNotes(t.address);
  const id = useId();
  const [cats, setCats] = useState<EventCategory[]>([]);
  const [party, setParty] = useState("");
  const [text, setText] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [withNotes, setWithNotes] = useState(false);
  const [shown, setShown] = useState(PAGE);

  const all = log.data?.events;
  const filtered = useMemo(() => {
    if (!all) return [];
    const p = party.trim();
    return filterLog(all, {
      categories: cats,
      ...(isWalletAddress(p) || /^C[A-Z2-7]{55}$/.test(p) ? { party: p } : {}),
      ...(from ? { fromLedger: Number(from) } : {}),
      ...(to ? { toLedger: Number(to) } : {}),
      text,
    }).reverse();
  }, [all, cats, party, from, to, text]);

  if (log.status === "error" && !log.data) return <ErrorBox title="Could not read the events" error={log.error} onRetry={log.reload} />;
  if (!log.data) return <Loading label="Reading events from the network…" />;
  const L = log.data;
  const first = L.events.find((e) => e.ledger >= L.completeFrom);
  const completeDate = first && first.ledger === L.completeFrom ? dateOf(first) : null;
  const partyBad = party.trim() !== "" && !isWalletAddress(party.trim()) && !/^C[A-Z2-7]{55}$/.test(party.trim());
  const hasNotes = Object.keys(notes).length > 0;

  const exportCsv = () =>
    downloadText(`issuerdesk-${t.symbol}-log-${L.latestLedger}.csv`, logToCsv([...filtered].reverse(), withNotes ? notes : undefined), "text/csv");
  const exportJson = () => {
    const file: LogFile = { version: 1, network: network.name, token: t.address, completeFrom: L.completeFrom, throughLedger: L.latestLedger, exportedAt: new Date().toISOString(), events: L.events };
    downloadText(`issuerdesk-${t.symbol}-log-${L.latestLedger}.json`, `${JSON.stringify(file, null, 2)}\n`);
  };

  return (
    <div className="space-y-5">
      <Notice>
        <span data-testid="log-complete">
          Complete from ledger {L.completeFrom}
          {completeDate ? ` (${completeDate})` : ""} to ledger {L.latestLedger}.
        </span>{" "}
        {L.fromSavedExport
          ? "Older events come from the export saved in the IssuerDesk repository by a scheduled job; newer ones are read live from the network."
          : "Stellar RPC keeps events for about seven days, so older events are not shown. Export the log regularly to keep a full record."}
        {L.truncated && " The network stopped returning pages early; reload to read the rest."}
      </Notice>

      <Card title="Filter">
        <div className="space-y-3">
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Kinds of event</legend>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map(([c, label]) => {
                const on = cats.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setCats(on ? cats.filter((x) => x !== c) : [...cats, c]);
                      setShown(PAGE);
                    }}
                    className={`min-h-9 rounded-full border px-3 text-sm ${on ? "border-brand-700 bg-brand-700 text-white" : "border-slate-300 bg-white hover:bg-slate-50"}`}
                    data-testid={`filter-${c}`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field htmlFor={`${id}-p`} label="Wallet or contract" error={partyBad ? "Enter a full G... or C... address." : null}>
              <Input id={`${id}-p`} value={party} onChange={(e) => setParty(e.target.value)} className="mono" spellCheck={false} data-testid="filter-party" />
            </Field>
            <Field htmlFor={`${id}-t`} label="Text">
              <Input id={`${id}-t`} value={text} onChange={(e) => setText(e.target.value)} data-testid="filter-text" />
            </Field>
            <Field htmlFor={`${id}-f`} label="From ledger">
              <Input id={`${id}-f`} inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value.replace(/\D/g, ""))} />
            </Field>
            <Field htmlFor={`${id}-to`} label="To ledger">
              <Input id={`${id}-to`} inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value.replace(/\D/g, ""))} />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={exportCsv} disabled={filtered.length === 0} data-testid="export-csv">
              Export {filtered.length} as CSV
            </Button>
            <Button variant="ghost" onClick={exportJson}>
              Export full log (JSON)
            </Button>
            {hasNotes && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={withNotes} onChange={(e) => setWithNotes(e.target.checked)} />
                Include my private notes in the CSV
              </label>
            )}
            <Button variant="ghost" onClick={log.reload} busy={log.status === "loading"}>
              Refresh
            </Button>
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Empty>{L.events.length === 0 ? "No events yet." : "No events match these filters."}</Empty>
      ) : (
        <Card title={`${filtered.length} event${filtered.length === 1 ? "" : "s"}, newest first`}>
          <ol className="divide-y divide-slate-100" data-testid="log-events">
            {filtered.slice(0, shown).map((e) => (
              <li key={e.id} className="py-3 text-sm" data-testid="log-event" data-event={e.name}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={e.category === "freeze" || e.category === "recovery" ? "amber" : e.category === "tokens" ? "blue" : "slate"}>{e.category}</Badge>
                  <span className="font-medium">{e.summary}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  <span>
                    Ledger {e.ledger}
                    {e.closedAt ? `, ${e.closedAt.replace("T", " ").replace(/\.\d+Z$|Z$/, " UTC")}` : ""}
                  </span>
                  <span>
                    {e.source}: <Address value={e.contract} />
                  </span>
                  <TxLink hash={e.txHash} />
                </div>
                {notes[e.txHash] && <p className="mt-1 text-xs text-slate-700">Your note (this browser only): {notes[e.txHash]}</p>}
              </li>
            ))}
          </ol>
          {shown < filtered.length && (
            <Button variant="secondary" className="mt-3" onClick={() => setShown(shown + PAGE)}>
              Show {Math.min(PAGE, filtered.length - shown)} more
            </Button>
          )}
        </Card>
      )}
    </div>
  );
}
