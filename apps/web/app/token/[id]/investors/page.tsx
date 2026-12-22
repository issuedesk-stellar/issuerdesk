"use client";

import {
  checkClaim,
  formatAmount,
  identityAddressFor,
  isWalletAddress,
  onboardingSteps,
  readClaims,
  readRegistration,
  sc,
  signClaim,
  type CountryRelation,
  type PlannedStep,
} from "@issuerdesk/sdk";
import { useId, useMemo, useState } from "react";

import { Address } from "@/components/address";
import { IssuerKeyPanel } from "@/components/issuer-key-panel";
import { PlanRunner } from "@/components/plan-runner";
import { RoleNeeded, useAllowed } from "@/components/roles";
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Notice, Select } from "@/components/ui";
import { chain, network } from "@/lib/config";
import { investorsFromLog } from "@/lib/investors";
import { useIssuerKey } from "@/lib/issuer-key";
import { useTokenLog } from "@/lib/log";
import { useToken } from "@/lib/token";
import { useAsync } from "@/lib/use-async";
import { useWallet } from "@/lib/wallet";

export default function InvestorsPage() {
  const { discovery } = useToken();
  const d = discovery.data!;
  const log = useTokenLog(d);
  const investors = useMemo(() => (log.data ? investorsFromLog(log.data.events) : []), [log.data]);
  const [lookup, setLookup] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  const id = useId();

  return (
    <div className="space-y-5">
      <Card title="Registered investors">
        {log.status === "loading" && !log.data && <Loading label="Reading registry events…" />}
        {log.status === "error" && <ErrorBox error={log.error} onRetry={log.reload} />}
        {log.data && (
          <>
            <p className="mb-3 text-xs text-slate-600">
              Rebuilt from the identity registry&apos;s events, complete from ledger {log.data.completeFrom}
              {log.data.fromSavedExport ? " (older events from the saved export)" : " (the network keeps about 7 days of events)"}. Wallets registered before that are not listed; look them up below.
            </p>
            {investors.length === 0 ? (
              <Empty>No registrations in the log.</Empty>
            ) : (
              <ul className="space-y-3" data-testid="investor-list">
                {investors.map((inv) => (
                  <li key={inv.wallet}>
                    <InvestorStatus wallet={inv.wallet} recoveredFrom={inv.recoveredFrom} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Card>

      <Card title="Look up a wallet">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setShown(lookup.trim());
          }}
        >
          <div className="min-w-64 flex-1">
            <Field htmlFor={`${id}-lookup`} label="Wallet address" error={shown && !isWalletAddress(shown) ? "Enter a G... or C... address." : null}>
              <Input id={`${id}-lookup`} value={lookup} onChange={(e) => setLookup(e.target.value)} className="mono" placeholder="G..." spellCheck={false} />
            </Field>
          </div>
          <Button type="submit" variant="secondary">
            Look up
          </Button>
        </form>
        {shown && isWalletAddress(shown) && (
          <div className="mt-3">
            <InvestorStatus wallet={shown} />
          </div>
        )}
      </Card>

      <OnboardCard />
    </div>
  );
}

function InvestorStatus({ wallet, recoveredFrom }: { wallet: string; recoveredFrom?: string }) {
  const { discovery } = useToken();
  const d = discovery.data!;
  const t = d.token!;
  const s = useAsync(async () => {
    const reg = await readRegistration(chain(), d.identityRegistry!, wallet);
    const a = [sc.address(wallet)];
    const [balance, frozen, frozenTokens] = await Promise.all([
      chain().read<bigint>(t.address, "balance", a),
      chain().read<boolean>(t.address, "is_frozen", a),
      chain().read<bigint>(t.address, "get_frozen_tokens", a),
    ]);
    const claims = reg ? await readClaims(chain(), reg.identity, d.topics.map((x) => x.topic)) : [];
    const checked = await Promise.all(claims.map(async (c) => ({ ...c, valid: (await checkClaim(chain(), reg!.identity, c)).ok })));
    return { reg, balance: BigInt(balance), frozen, frozenTokens: BigInt(frozenTokens), claims: checked, now: Date.now() / 1000 };
  }, [wallet, d]);

  if (s.status === "loading" && !s.data) return <Loading label="Reading wallet status…" />;
  if (s.status === "error") return <ErrorBox error={s.error} onRetry={s.reload} />;
  const v = s.data!;
  const now = v.now;
  return (
    <div className="rounded-md border border-slate-200 p-3 text-sm" data-testid={`investor-${wallet}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Address value={wallet} />
        {v.reg ? <Badge tone="green">Registered</Badge> : <Badge tone="red">Not registered</Badge>}
        {v.frozen && <Badge tone="red">Wallet frozen</Badge>}
        {recoveredFrom && (
          <span className="text-xs text-slate-600">
            recovered from <Address value={recoveredFrom} />
          </span>
        )}
      </div>
      <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[auto,1fr]">
        <dt className="text-slate-600">Balance</dt>
        <dd>
          {formatAmount(v.balance, t.decimals)} {t.symbol}
          {v.frozenTokens > 0n && ` (${formatAmount(v.frozenTokens, t.decimals)} frozen)`}
        </dd>
        {v.reg && (
          <>
            <dt className="text-slate-600">Identity</dt>
            <dd>
              <Address value={v.reg.identity} />
            </dd>
            <dt className="text-slate-600">Countries</dt>
            <dd>{v.reg.countries.map((c) => `${c.code} (${c.type.replace(/([A-Z])/g, " $1").trim().toLowerCase()})`).join(", ") || "None"}</dd>
            <dt className="text-slate-600">Proofs</dt>
            <dd>
              {v.claims.length === 0 ? (
                "None"
              ) : (
                <ul className="space-y-1">
                  {v.claims.map((c) => {
                    const trusted = d.topics.find((x) => x.topic === c.topic)?.issuers.includes(c.issuer);
                    const exp = c.validUntil !== null ? Number(c.validUntil) : null;
                    return (
                      <li key={toKey(c.id)} className="flex flex-wrap items-center gap-2">
                        Topic {c.topic}
                        {c.valid && trusted ? <Badge tone="green">Valid</Badge> : <Badge tone="red">{!trusted ? "Untrusted issuer" : exp !== null && exp <= now ? "Expired" : "Not valid"}</Badge>}
                        {exp !== null && <span className="text-xs text-slate-600">expires {new Date(exp * 1000).toISOString().slice(0, 10)}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </dd>
          </>
        )}
      </dl>
    </div>
  );
}

const toKey = (b: Uint8Array) => Array.from(b.slice(0, 8), (x) => x.toString(16).padStart(2, "0")).join("");

const RELATIONS: CountryRelation["type"][] = ["Residence", "Citizenship", "TaxResidency", "SourceOfFunds"];

function OnboardCard() {
  const { discovery, refresh } = useToken();
  const d = discovery.data!;
  const { address } = useWallet();
  const issuer = useIssuerKey();
  const perm = useAllowed("register_identity");
  const id = useId();
  const [wallet, setWallet] = useState("");
  const [country, setCountry] = useState("");
  const [relation, setRelation] = useState<CountryRelation["type"]>("Residence");
  const [days, setDays] = useState("365");
  const [steps, setSteps] = useState<PlannedStep[] | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const claimIssuer = d.issuers[0];
  const topics = d.topics.filter((t) => t.issuers.length > 0).map((t) => t.topic);

  const prepare = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const w = wallet.trim();
    const code = Number(country);
    const validDays = Number(days);
    if (!isWalletAddress(w)) return setFormError("Enter the investor's wallet address (G... or C...).");
    if (!Number.isInteger(code) || code < 1 || code > 999) return setFormError("Enter a numeric ISO 3166-1 country code from 1 to 999, for example 840 for the United States.");
    if (!Number.isInteger(validDays) || validDays < 1 || validDays > 3650) return setFormError("Proof validity must be 1 to 3650 days.");
    if (!address || !issuer.key) return;
    const owner = address;
    const identity = identityAddressFor(network.networkPassphrase, owner, d.token!.address, w);
    const now = BigInt(Math.floor(Date.now() / 1000));
    const claims = d.topics
      .filter((t) => t.issuers.length > 0)
      .map((t) =>
        signClaim({
          key: issuer.key!,
          networkPassphrase: network.networkPassphrase,
          claimIssuer: t.issuers.includes(claimIssuer!) ? claimIssuer! : t.issuers[0]!,
          identity,
          topic: t.topic,
          createdAt: now - 60n,
          validUntil: now + BigInt(validDays) * 86_400n,
        }),
      );
    const plan = onboardingSteps({
      networkPassphrase: network.networkPassphrase,
      token: d.token!.address,
      identityRegistry: d.identityRegistry!,
      operator: owner,
      wallet: w,
      identityOwner: owner,
      countries: [{ party: "Individual", type: relation, code } as CountryRelation],
      claims,
    });
    setSteps(plan.steps);
  };

  return (
    <Card title="Onboard an investor">
      <div className="space-y-4">
        <Notice>
          IssuerDesk never collects names, documents or birth dates. You check the investor off-chain; on-chain you record only their wallet, a country code, and a proof signed
          with your issuer key that holds nothing but its validity dates.
        </Notice>
        <RoleNeeded action="register_identity" />
        {!address ? (
          <Notice tone="warn">Connect a wallet with the manager role on the identity registry to onboard investors.</Notice>
        ) : !perm.ok && !perm.loading ? (
          <Notice tone="warn">{perm.reason}</Notice>
        ) : null}
        <div className="rounded-md border border-slate-200 p-3">
          <h3 className="mb-2 text-sm font-semibold">1. Issuer key</h3>
          <IssuerKeyPanel claimIssuer={claimIssuer} registry={d.claimTopicsAndIssuers ?? undefined} topics={topics} />
        </div>
        <form onSubmit={prepare} className="space-y-3 rounded-md border border-slate-200 p-3" noValidate>
          <h3 className="text-sm font-semibold">2. Investor</h3>
          <Field htmlFor={`${id}-wallet`} label="Investor wallet">
            <Input id={`${id}-wallet`} value={wallet} onChange={(e) => setWallet(e.target.value)} className="mono" placeholder="G..." spellCheck={false} data-testid="onboard-wallet" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field htmlFor={`${id}-country`} label="Country code" hint="Numeric ISO 3166-1, e.g. 840 United States, 276 Germany, 76 Brazil.">
              <Input id={`${id}-country`} inputMode="numeric" value={country} onChange={(e) => setCountry(e.target.value)} data-testid="onboard-country" />
            </Field>
            <Field htmlFor={`${id}-rel`} label="Relationship">
              <Select id={`${id}-rel`} value={relation} onChange={(e) => setRelation(e.target.value as CountryRelation["type"])}>
                {RELATIONS.map((r) => (
                  <option key={r} value={r}>
                    {r.replace(/([A-Z])/g, " $1").trim()}
                  </option>
                ))}
              </Select>
            </Field>
            <Field htmlFor={`${id}-days`} label="Proof valid for (days)">
              <Input id={`${id}-days`} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
            </Field>
          </div>
          {formError && (
            <p role="alert" className="text-sm text-red-700">
              {formError}
            </p>
          )}
          <Button type="submit" variant="secondary" disabled={!address || !issuer.key || !perm.ok} data-testid="onboard-prepare">
            Review the transactions
          </Button>
          {!issuer.key && <p className="text-xs text-slate-600">Load or generate the issuer key first.</p>}
        </form>
        {steps && (
          <div className="rounded-md border border-slate-200 p-3">
            <h3 className="mb-2 text-sm font-semibold">3. Sign</h3>
            <PlanRunner key={steps.map((s) => s.key).join("|")} steps={steps} startLabel="Sign and onboard" onComplete={refresh} />
          </div>
        )}
      </div>
    </Card>
  );
}
