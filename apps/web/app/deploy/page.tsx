"use client";

import {
  MODULES,
  MODULE_KINDS,
  buildDeployPlan,
  isContractId,
  newDeploymentId,
  summarizeModule,
  validateConfig,
  type DeployConfig,
  type DeployPlan,
  type ModuleConfig,
  type ModuleKind,
} from "@issuerdesk/sdk";
import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";

import { Address } from "@/components/address";
import { IssuerKeyPanel } from "@/components/issuer-key-panel";
import { ModuleConfigForm, defaultModule } from "@/components/module-form";
import { PlanRunner } from "@/components/plan-runner";
import { Badge, Button, Card, Field, Input, Notice } from "@/components/ui";
import { network } from "@/lib/config";
import { forgetDeployment, readDeployments, saveDeployment, updateDeployment, type SavedDeployment } from "@/lib/deployments";
import { useIssuerKey } from "@/lib/issuer-key";
import { useWallet } from "@/lib/wallet";

interface Draft {
  name: string;
  symbol: string;
  topics: string;
  issuerMode: "deploy" | "existing";
  existingIssuer: string;
  modules: Partial<Record<ModuleKind, ModuleConfig>>;
}

const DEFAULT_DRAFT: Draft = {
  name: "",
  symbol: "",
  topics: "1",
  issuerMode: "deploy",
  existingIssuer: "",
  modules: { country_allow: { kind: "country_allow", countries: [] } },
};

function parseTopics(text: string): number[] | null {
  const parts = text.split(/[\s,]+/).filter(Boolean).map(Number);
  if (!parts.length || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 0xffffffff)) return null;
  return parts;
}

export default function DeployPage() {
  const { address } = useWallet();
  const issuer = useIssuerKey();
  const id = useId();
  const [draft, setDraft] = useState<Draft>(DEFAULT_DRAFT);
  const [active, setActive] = useState<{ plan: DeployPlan } | null>(null);
  const [saved, setSaved] = useState<SavedDeployment[]>([]);

  useEffect(() => {
    // localStorage is only available after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaved(readDeployments());
  }, []);
  const reloadSaved = () => setSaved(readDeployments());

  const topicsKey = parseTopics(draft.topics)?.join(",") ?? null;
  const topics = topicsKey === null ? null : topicsKey.split(",").map(Number);
  const config: DeployConfig | null = useMemo(() => {
    const topics = topicsKey === null ? null : topicsKey.split(",").map(Number);
    if (!address || !topics) return null;
    const issuerCfg =
      draft.issuerMode === "deploy"
        ? issuer.publicKeyHex
          ? ({ mode: "deploy", signingPublicKey: issuer.publicKeyHex } as const)
          : null
        : ({ mode: "existing", address: draft.existingIssuer.trim() } as const);
    if (!issuerCfg) return null;
    return {
      version: 1,
      deploymentId: "0".repeat(32),
      network: network.name,
      deployer: address,
      manager: address,
      token: { name: draft.name.trim(), symbol: draft.symbol.trim() },
      topics,
      issuer: issuerCfg,
      modules: MODULE_KINDS.map((k) => draft.modules[k]).filter((m): m is ModuleConfig => !!m),
    };
  }, [address, topicsKey, draft, issuer.publicKeyHex]);
  const problems = config ? validateConfig(config) : [];

  const review = () => {
    if (!config) return;
    const plan = buildDeployPlan({ ...config, deploymentId: newDeploymentId() });
    setActive({ plan });
  };

  const resume = (d: SavedDeployment) => {
    setActive({ plan: buildDeployPlan(d.config) });
    window.scrollTo({ top: 0 });
  };

  if (active) {
    const { plan } = active;
    const isSaved = saved.some((s) => s.config.deploymentId === plan.config.deploymentId);
    const record = saved.find((s) => s.config.deploymentId === plan.config.deploymentId);
    const wrongWallet = address !== plan.config.deployer;
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-semibold">
          Deploy {plan.config.token.name} ({plan.config.token.symbol})
        </h1>
        <Card title="What will be deployed">
          <div className="space-y-2 text-sm">
            <p>
              Token address (fixed before anything is sent): <Address value={plan.addresses.token} full />
            </p>
            <p>Proof topics required: {plan.config.topics.join(", ")}.</p>
            <ul className="list-disc pl-5">
              {plan.config.modules.length ? plan.config.modules.map((m) => <li key={m.kind}>{summarizeModule(m, 7)}</li>) : <li>No rule modules.</li>}
            </ul>
            <p className="text-xs text-slate-600">
              Every contract address is derived from your wallet and this deployment&apos;s id, so running again after an interruption picks up where it stopped and never
              deploys twice. Progress settings are saved in this browser (no keys).
            </p>
          </div>
        </Card>
        {wrongWallet && (
          <Notice tone="warn">
            This deployment was started by <Address value={plan.config.deployer} />. Connect that wallet to continue it.
          </Notice>
        )}
        {plan.config.issuer.mode === "deploy" && issuer.publicKeyHex !== plan.config.issuer.signingPublicKey && (
          <Notice tone="warn">The issuer key this deployment allows is not loaded. You can still deploy, but load or keep that key file to sign investor proofs later.</Notice>
        )}
        <Card title="Transactions">
          {!isSaved && !wrongWallet && (
            <Notice>
              Review the list. Signing the first transaction saves this deployment in your browser so you can resume it.
            </Notice>
          )}
          <PlanRunner
            steps={plan.steps}
            startLabel="Sign and deploy"
            onTx={(key, hash) => {
              if (!readDeployments().some((s) => s.config.deploymentId === plan.config.deploymentId)) {
                saveDeployment({ config: plan.config, token: plan.addresses.token, startedAt: new Date().toISOString(), txs: {} });
              }
              updateDeployment(plan.config.deploymentId, (d) => ({ ...d, txs: { ...d.txs, [key]: hash } }));
              reloadSaved();
            }}
            onComplete={() => {
              if (!readDeployments().some((s) => s.config.deploymentId === plan.config.deploymentId)) {
                saveDeployment({ config: plan.config, token: plan.addresses.token, startedAt: new Date().toISOString(), txs: {} });
              }
              updateDeployment(plan.config.deploymentId, (d) => ({ ...d, completedAt: d.completedAt ?? new Date().toISOString() }));
              reloadSaved();
            }}
          />
        </Card>
        {record?.completedAt && (
          <Card title="Your token is live on testnet">
            <div className="space-y-3 text-sm">
              <p>Next: onboard investors (each needs an identity, a country and a signed proof), then mint.</p>
              {plan.config.issuer.mode === "deploy" && <IssuerKeyPanel claimIssuer={plan.addresses.claimIssuer} registry={plan.addresses.claimTopicsAndIssuers} topics={plan.config.topics} />}
              <Link href={`/token/${plan.addresses.token}/investors`} className="inline-block rounded-md bg-brand-700 px-4 py-2 font-medium text-white" data-testid="open-new-token">
                Open the token
              </Link>
            </div>
          </Card>
        )}
        <Button variant="ghost" onClick={() => setActive(null)}>
          Back to the form
        </Button>
      </div>
    );
  }

  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Deploy a regulated token</h1>
      <Notice tone="warn">
        Testnet, unaudited. This deploys the OpenZeppelin stellar-contracts v0.8.0 example contracts. It is software, not legal advice, and does not make a token legally
        compliant.
      </Notice>

      {saved.length > 0 && (
        <Card title="Deployments started in this browser">
          <ul className="divide-y divide-slate-100">
            {saved.map((d) => (
              <li key={d.config.deploymentId} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="font-medium">
                  {d.config.token.name} ({d.config.token.symbol})
                </span>
                <Badge tone={d.completedAt ? "green" : "amber"}>{d.completedAt ? "complete" : `${Object.keys(d.txs).length} transactions sent`}</Badge>
                <Address value={d.token} />
                <span className="ml-auto flex gap-2">
                  {d.completedAt ? (
                    <Link className="text-brand-700 underline" href={`/token/${d.token}`}>
                      Open
                    </Link>
                  ) : (
                    <Button variant="secondary" onClick={() => resume(d)} data-testid="resume-deployment">
                      Resume
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    onClick={() => {
                      forgetDeployment(d.config.deploymentId);
                      reloadSaved();
                    }}
                  >
                    Forget
                  </Button>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-600">Forgetting only removes the record from this browser; contracts already deployed stay on the network.</p>
        </Card>
      )}

      <Card title="1. Wallet">
        {address ? (
          <p className="text-sm">
            <Address value={address} full /> will deploy every contract, be their admin, and hold the manager role during setup. You can grant roles to others later.
          </p>
        ) : (
          <p className="text-sm text-slate-700">Connect a wallet (top right). On testnet you can create and fund a key in this tab.</p>
        )}
      </Card>

      <Card title="2. Token">
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <Field htmlFor={`${id}-n`} label="Name" hint="Public on the network. Use a product name, not a person's name.">
            <Input id={`${id}-n`} value={draft.name} onChange={(e) => set({ name: e.target.value })} maxLength={64} data-testid="deploy-name" />
          </Field>
          <Field htmlFor={`${id}-s`} label="Symbol" hint="1 to 12 letters or digits.">
            <Input id={`${id}-s`} value={draft.symbol} onChange={(e) => set({ symbol: e.target.value.toUpperCase() })} maxLength={12} data-testid="deploy-symbol" />
          </Field>
        </div>
        <p className="mt-2 text-xs text-slate-600">7 decimals, like XLM and USDC on Stellar.</p>
      </Card>

      <Card title="3. Proofs and issuer">
        <div className="space-y-3">
          <Field htmlFor={`${id}-t`} label="Required proof topics" hint="Numbers separated by commas. Topic 1 is commonly used for KYC. Every holder needs a valid proof for each topic." error={topics ? null : "Use whole numbers."}>
            <Input id={`${id}-t`} value={draft.topics} onChange={(e) => set({ topics: e.target.value })} className="sm:w-48" />
          </Field>
          <fieldset className="space-y-2 text-sm">
            <legend className="font-medium">Claim issuer</legend>
            <label className="flex items-start gap-2">
              <input type="radio" name="issuer" checked={draft.issuerMode === "deploy"} onChange={() => set({ issuerMode: "deploy" })} className="mt-1" />
              <span>Deploy a new claim issuer and allow an issuer key to sign proofs (recommended).</span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="issuer" checked={draft.issuerMode === "existing"} onChange={() => set({ issuerMode: "existing" })} className="mt-1" />
              <span>Trust a claim issuer contract that already exists.</span>
            </label>
          </fieldset>
          {draft.issuerMode === "deploy" ? (
            <IssuerKeyPanel />
          ) : (
            <Field htmlFor={`${id}-i`} label="Claim issuer contract" error={draft.existingIssuer && !isContractId(draft.existingIssuer.trim()) ? "Enter a C... address." : null}>
              <Input id={`${id}-i`} value={draft.existingIssuer} onChange={(e) => set({ existingIssuer: e.target.value })} className="mono" />
            </Field>
          )}
        </div>
      </Card>

      <Card title="4. Rules">
        <div className="space-y-4">
          <p className="text-sm text-slate-700">Choose the rules every transfer or mint must pass. You can add, change or remove rules after deployment.</p>
          {MODULE_KINDS.map((k) => {
            const m = draft.modules[k];
            return (
              <div key={k} className="rounded-md border border-slate-200 p-3">
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={!!m}
                    onChange={(e) => set({ modules: { ...draft.modules, [k]: e.target.checked ? defaultModule(k) : undefined } })}
                    data-testid={`deploy-module-${k}`}
                  />
                  {MODULES[k].label}
                </label>
                {m ? (
                  <div className="mt-2">
                    <ModuleConfigForm value={m} onChange={(c) => set({ modules: { ...draft.modules, [k]: c } })} />
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-slate-600">{MODULES[k].description}</p>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <Card title="5. Review">
        {!config ? (
          <p className="text-sm text-slate-700">{!address ? "Connect a wallet." : !topics ? "Fix the proof topics." : "Generate or load an issuer key, or choose an existing claim issuer."}</p>
        ) : problems.length ? (
          <ul className="list-disc space-y-1 pl-5 text-sm text-red-700" role="alert">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">Ready. The next screen lists every transaction before you sign anything.</p>
        )}
        <Button className="mt-3" onClick={review} disabled={!config || problems.length > 0} data-testid="deploy-review">
          List the transactions
        </Button>
      </Card>
    </div>
  );
}
