"use client";

import { CORE_LABELS, LEDGERS_PER_DAY, MODULES, formatAmount, type ContractHealth, type Finding } from "@issuerdesk/sdk";

import { Address, TxLink } from "@/components/address";
import { useConfirm } from "@/components/confirm";
import { Badge, Button, Card, Empty, Notice } from "@/components/ui";
import { chain, demoDeployment, isDemoToken } from "@/lib/config";
import { useToken } from "@/lib/token";
import { useWallet } from "@/lib/wallet";

const SEVERITY = { error: ["red", "Problem"], warning: ["amber", "Warning"], info: ["slate", "Note"] } as const;

export default function Overview() {
  const { id, discovery, refresh } = useToken();
  const { address } = useWallet();
  const confirm = useConfirm();
  const d = discovery.data!;
  const t = d.token!;

  const kindLabel = (c: ContractHealth) =>
    c.kind in CORE_LABELS ? CORE_LABELS[c.kind as keyof typeof CORE_LABELS].label : c.kind in MODULES ? MODULES[c.kind as keyof typeof MODULES].label : c.kind === "claim_issuer" ? "Claim issuer" : "Unknown module";

  const days = (c: ContractHealth) => (c.liveUntilLedger === null ? null : Math.floor((c.liveUntilLedger - d.latestLedger) / LEDGERS_PER_DAY));

  const extend = () =>
    confirm.open({
      title: "Extend storage time to live",
      summary: (
        <>
          <p>Keeps the token&apos;s {d.contracts.length} contracts and their code on the network for 14 more days, so they are not archived.</p>
          <p>Anyone can pay for this; no role is needed. Code entries are large, so this takes several transactions and costs more than usual testnet fees.</p>
        </>
      ),
      requirement: <span className="text-xs text-slate-700">Needs any funded wallet.</span>,
      run: async (signer) => {
        const ledgers = 14 * LEDGERS_PER_DAY;
        const contracts = d.contracts.filter((c) => c.exists).map((c) => c.address);
        const hashes = [...new Set(d.contracts.map((c) => c.wasmHash).filter((h): h is string => !!h))];
        const out = [await chain().extendTtl(signer, contracts, [], ledgers)];
        for (let i = 0; i < hashes.length; i += 2) out.push(await chain().extendTtl(signer, [], hashes.slice(i, i + 2), ledgers));
        return out;
      },
      onDone: refresh,
    });

  return (
    <div className="space-y-5">
      {confirm.node}
      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Token">
          <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-slate-600">Total supply</dt>
            <dd data-testid="total-supply">
              {formatAmount(t.totalSupply, t.decimals)} {t.symbol}
            </dd>
            <dt className="text-slate-600">Decimals</dt>
            <dd>{t.decimals}</dd>
            <dt className="text-slate-600">Status</dt>
            <dd>{t.paused ? <Badge tone="red">Paused</Badge> : <Badge tone="green">Active</Badge>}</dd>
            <dt className="text-slate-600">Admin</dt>
            <dd>{t.admin ? <Address value={t.admin} /> : "Unknown"}</dd>
          </dl>
        </Card>
        <Card title="Identity">
          <dl className="space-y-1.5 text-sm">
            <dt className="text-slate-600">Required proofs</dt>
            <dd>
              {d.topics.length === 0
                ? "None"
                : d.topics.map((tp) => (
                    <div key={tp.topic}>
                      Topic {tp.topic}: {tp.issuers.length} trusted issuer{tp.issuers.length === 1 ? "" : "s"}
                    </div>
                  ))}
            </dd>
            <dt className="text-slate-600">Identity registry</dt>
            <dd>{d.identityRegistry ? <Address value={d.identityRegistry} /> : "Not set"}</dd>
          </dl>
        </Card>
        <Card title="Rules">
          <p className="text-sm">
            {d.modules.length} rule module{d.modules.length === 1 ? "" : "s"} registered.
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {d.modules.map((m) => (
              <li key={m.address}>{m.kind ? MODULES[m.kind].label : `Unknown (${m.name ?? "no name"})`}</li>
            ))}
          </ul>
        </Card>
      </div>

      <Card title="Health check" actions={<Button variant="secondary" onClick={refresh} busy={discovery.status === "loading"}>Check again</Button>}>
        {d.findings.length === 0 ? (
          <p className="text-sm text-green-800" data-testid="health-ok">
            Every contract is linked both ways, every rule module is bound and connected, and no storage is close to expiring.
          </p>
        ) : (
          <ul className="space-y-3" data-testid="health-findings">
            {d.findings.map((f: Finding, i) => (
              <li key={`${f.code}-${f.contract}-${i}`} className="rounded-md border border-slate-200 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={SEVERITY[f.severity][0]}>{SEVERITY[f.severity][1]}</Badge>
                  <span className="font-medium">{f.title}</span>
                </div>
                <p className="mt-1 text-slate-700">{f.detail}</p>
                {f.fix && <p className="mt-1 text-slate-700">Fix: {f.fix}</p>}
                <p className="mt-1">
                  <Address value={f.contract} />
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title="Contracts"
        actions={
          <Button variant="secondary" onClick={extend} disabled={!address} title={address ? undefined : "Connect a wallet to pay for the extension"}>
            Extend storage by 14 days
          </Button>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3 font-medium">Contract</th>
                <th className="py-2 pr-3 font-medium">Address</th>
                <th className="py-2 pr-3 font-medium">Storage lives</th>
                <th className="py-2 font-medium">Code</th>
              </tr>
            </thead>
            <tbody>
              {d.contracts.map((c) => {
                const left = days(c);
                return (
                  <tr key={c.address} className="border-t border-slate-100">
                    <td className="py-2 pr-3">{kindLabel(c)}</td>
                    <td className="py-2 pr-3">
                      <Address value={c.address} />
                    </td>
                    <td className="py-2 pr-3">{!c.exists ? <Badge tone="red">Missing</Badge> : left === null ? "Unknown" : left < 0 ? <Badge tone="red">Archived</Badge> : `${left} more day${left === 1 ? "" : "s"}`}</td>
                    <td className="py-2">
                      {c.codeVerified === true ? <Badge tone="green">Matches IssuerDesk build</Badge> : c.codeVerified === false ? <Badge tone="amber">Different code</Badge> : <Badge>Not checked</Badge>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {isDemoToken(id) && demoDeployment && (
        <Card title="How the demo was set up">
          <Notice>The three investors are made-up demo data. Every step below is a real testnet transaction recorded in deployments/testnet.json.</Notice>
          {demoDeployment.mainFlow.length === 0 ? (
            <Empty>No steps recorded.</Empty>
          ) : (
            <ol className="mt-3 space-y-2 text-sm">
              {demoDeployment.mainFlow.map((s) => (
                <li key={s.step} className="flex flex-wrap items-baseline gap-2">
                  <span>{s.step}</span>
                  {s.hash ? <TxLink hash={s.hash} /> : <span className="text-slate-600">{s.result}</span>}
                </li>
              ))}
            </ol>
          )}
        </Card>
      )}
    </div>
  );
}
