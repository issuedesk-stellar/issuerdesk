"use client";

import {
  HOOK_LABELS,
  duration,
  MODULES,
  MODULE_KINDS,
  addModulePlan,
  complianceCalls,
  formatAmount,
  isWalletAddress,
  moduleCalls,
  newDeploymentId,
  parseAmount,
  readRegistration,
  sc,
  summarizeModule,
  validateModule,
  type DiscoveredModule,
  type LogEvent,
  type ModuleConfig,
  type ModuleKind,
  type PlannedStep,
  type Signer,
  type TxResult,
} from "@issuerdesk/sdk";
import { useId, useMemo, useState } from "react";

import { Address } from "@/components/address";
import { useConfirm } from "@/components/confirm";
import { ModuleConfigForm, defaultModule } from "@/components/module-form";
import { PlanRunner } from "@/components/plan-runner";
import { RoleNeeded, useAllowed } from "@/components/roles";
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Notice, Select } from "@/components/ui";
import { chain, network } from "@/lib/config";
import { investorsFromLog } from "@/lib/investors";
import { useTokenLog, type TokenLog } from "@/lib/log";
import { useToken } from "@/lib/token";
import { submitCall } from "@/lib/tx";
import { useAsync } from "@/lib/use-async";
import { useWallet } from "@/lib/wallet";

export default function RulesPage() {
  const { discovery } = useToken();
  const d = discovery.data!;
  const log = useTokenLog(d);
  return (
    <div className="space-y-5">
      <Notice>
        Rules are compliance modules. On each transfer, mint or burn, the compliance contract runs every module registered for that operation, in order; the first module that
        refuses stops it. Changes take effect from the next operation.
      </Notice>
      {d.modules.length === 0 ? (
        <Empty>No rule modules are registered. Every identity-verified transfer goes through.</Empty>
      ) : (
        d.modules.map((m) => <ModuleCard key={m.address} m={m} log={log.data ?? null} />)
      )}
      <AddModuleCard log={log.data ?? null} />
    </div>
  );
}

/** Countries or wallets a module lists, rebuilt from its events. */
function listFromLog(events: LogEvent[], module: string, add: string, remove: string, field: string): (string | number)[] {
  const set = new Set<string | number>();
  for (const e of events) {
    if (e.contract !== module) continue;
    const v = (e.data as Record<string, unknown>)[field] as string | number;
    if (e.name === add) set.add(v);
    if (e.name === remove) set.delete(v);
  }
  return [...set];
}

function ModuleCard({ m, log }: { m: DiscoveredModule; log: TokenLog | null }) {
  const { discovery, refresh } = useToken();
  const d = discovery.data!;
  const confirm = useConfirm();
  const remove = useAllowed("register_module");
  if (!m.kind) {
    return (
      <Card title={`Unknown module${m.name ? `: ${m.name}` : ""}`}>
        <p className="text-sm">
          <Address value={m.address} />
        </p>
        <p className="mt-2 text-sm text-slate-700">IssuerDesk does not know this module, so it cannot show or change its settings. The transfer checker reports it as unknown.</p>
        <Hooks hooks={m.hooks} />
      </Card>
    );
  }
  const info = MODULES[m.kind];
  const removeModule = () =>
    confirm.open({
      title: `Remove the ${info.label} rule`,
      danger: true,
      summary: (
        <>
          <p>Unregisters the module from {m.hooks.map((h) => HOOK_LABELS[h]).join(", ")} ({m.hooks.length} transaction{m.hooks.length === 1 ? "" : "s"}). From the next operation the rule no longer applies.</p>
          {info.needsComplianceAddress && <p>This module keeps running totals. If you add it back later, its books start from where they stopped and may be wrong.</p>}
        </>
      ),
      requirement: <RoleNeeded action="register_module" />,
      askReason: true,
      run: async (signer: Signer) => {
        const out: TxResult[] = [];
        for (const h of m.hooks) out.push(await submitCall(signer, complianceCalls.removeModuleFrom(d.compliance!, h, m.address, signer.address)));
        return out;
      },
      onDone: refresh,
    });
  return (
    <Card title={info.label} actions={<Button variant="ghost" onClick={removeModule} disabled={!remove.ok} title={remove.reason ?? undefined}>Remove rule</Button>}>
      {confirm.node}
      <div className="space-y-3 text-sm">
        <p className="text-slate-700">{info.description}</p>
        <p>
          <Address value={m.address} />
        </p>
        <Hooks hooks={m.hooks} missing={m.missingHooks} />
        <ModuleSettings m={m} kind={m.kind} log={log} />
      </div>
    </Card>
  );
}

function Hooks({ hooks, missing = [] }: { hooks: DiscoveredModule["hooks"]; missing?: DiscoveredModule["hooks"] }) {
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-xs">
      Applies to:
      {hooks.map((h) => (
        <Badge key={h} tone="blue">
          {HOOK_LABELS[h]}
        </Badge>
      ))}
      {missing.map((h) => (
        <Badge key={h} tone="red">
          not on {HOOK_LABELS[h]}
        </Badge>
      ))}
    </p>
  );
}

function ModuleSettings({ m, kind, log }: { m: DiscoveredModule; kind: ModuleKind; log: TokenLog | null }) {
  const { discovery, refresh } = useToken();
  const d = discovery.data!;
  const t = d.token!;
  const confirm = useConfirm();
  const perm = useAllowed("configure_module", m.address);
  const id = useId();
  const [input, setInput] = useState("");
  const [input2, setInput2] = useState("");
  const [inputErr, setInputErr] = useState<string | null>(null);
  const tok = sc.address(t.address);

  const settings = useAsync(async () => {
    switch (kind) {
      case "initial_lockup_period":
        return { period: Number(await chain().read<number>(m.address, "get_lockup_period", [tok])) };
      case "max_balance":
        return { max: BigInt(await chain().read<bigint>(m.address, "get_max_balance", [tok])) };
      case "supply_limit":
        return {
          limit: BigInt(await chain().read<bigint>(m.address, "get_supply_limit", [tok])),
          count: BigInt(await chain().read<bigint>(m.address, "get_supply_count", [tok])),
        };
      case "time_transfers_limits":
        return {
          limits: (await chain().read<{ limit_duration: number; limit_value: bigint }[]>(m.address, "get_time_transfer_limits", [tok])).map((l) => ({
            duration: Number(l.limit_duration),
            value: BigInt(l.limit_value),
          })),
        };
      default:
        return {};
    }
  }, [m.address, kind, d]);

  const act = (title: string, summary: string, call: (signer: Signer) => ReturnType<typeof moduleCalls.allowUser>) =>
    confirm.open({
      title,
      summary: <p>{summary}</p>,
      requirement: <RoleNeeded action="configure_module" module={m.address} />,
      run: (signer) => submitCall(signer, call(signer)),
      onDone: () => {
        setInput("");
        setInput2("");
        refresh();
      },
    });

  const controls = !perm.ok ? <p className="text-xs text-slate-600">{perm.reason}</p> : null;
  const fmt = (v: bigint) => formatAmount(v, t.decimals);

  if (kind === "country_allow" || kind === "country_restrict") {
    const allow = kind === "country_allow";
    const listed = log ? (listFromLog(log.events, m.address, allow ? "country_allowed" : "country_restricted", allow ? "country_unallowed" : "country_unrestricted", "country") as number[]) : null;
    const code = Number(input);
    const validCode = Number.isInteger(code) && code >= 1 && code <= 999;
    return (
      <div className="space-y-3">
        {confirm.node}
        <div>
          <p className="font-medium">{allow ? "Allowed countries" : "Restricted countries"}</p>
          {listed === null ? (
            <Loading label="Reading the rule's history…" />
          ) : listed.length ? (
            <ul className="mt-1 flex flex-wrap gap-2" data-testid={`listed-${kind}`}>
              {listed.map((c) => (
                <li key={c} className="flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5">
                  {c}
                  {perm.ok && (
                    <button
                      type="button"
                      className="text-xs text-red-700"
                      aria-label={`Remove country ${c}`}
                      onClick={() =>
                        act(`Remove country ${c}`, allow ? `Recipients whose only country is ${c} can no longer receive tokens.` : `Recipients with country ${c} can receive tokens again.`, (s) =>
                          allow ? moduleCalls.removeAllowedCountry(m.address, t.address, c, s.address) : moduleCalls.removeCountryRestriction(m.address, t.address, c, s.address),
                        )
                      }
                    >
                      ×
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-slate-600">None in the log.</p>
          )}
          {log && <p className="mt-1 text-xs text-slate-600">From the module&apos;s events since ledger {log.completeFrom}. Use the check below for anything older.</p>}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field htmlFor={`${id}-c`} label="Country code" error={input && !validCode ? "Use a number from 1 to 999." : inputErr}>
            <Input id={`${id}-c`} inputMode="numeric" value={input} onChange={(e) => setInput(e.target.value)} className="w-32" data-testid={`country-input-${kind}`} />
          </Field>
          <CountryCheck module={m.address} token={t.address} code={validCode ? code : null} fn={allow ? "is_country_allowed" : "is_country_restricted"} />
          {perm.ok && (
            <Button
              variant="secondary"
              disabled={!validCode}
              data-testid={`country-add-${kind}`}
              onClick={() =>
                act(allow ? `Allow country ${code}` : `Restrict country ${code}`, allow ? `Recipients registered with country ${code} will pass this rule.` : `Recipients registered with country ${code} will be refused.`, (s) =>
                  allow ? moduleCalls.addAllowedCountry(m.address, t.address, code, s.address) : moduleCalls.addCountryRestriction(m.address, t.address, code, s.address),
                )
              }
            >
              {allow ? "Allow" : "Restrict"}
            </Button>
          )}
        </div>
        {controls}
      </div>
    );
  }

  if (kind === "transfer_allow") {
    const users = log ? (listFromLog(log.events, m.address, "user_allowed", "user_disallowed", "user") as string[]) : null;
    const valid = isWalletAddress(input.trim());
    return (
      <div className="space-y-3">
        {confirm.node}
        <p className="font-medium">Allowlisted wallets</p>
        {users === null ? (
          <Loading />
        ) : users.length ? (
          <ul className="space-y-1">
            {users.map((u) => (
              <li key={u} className="flex flex-wrap items-center gap-2">
                <Address value={u} />
                {perm.ok && (
                  <Button variant="ghost" onClick={() => act("Remove from the allowlist", "Transfers where neither side is allowlisted will be refused.", (s) => moduleCalls.disallowUser(m.address, t.address, u, s.address))}>
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-600">None in the log.</p>
        )}
        {perm.ok && (
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-64 flex-1">
              <Field htmlFor={`${id}-u`} label="Add a wallet" error={input && !valid ? "Enter a G... or C... address." : null}>
                <Input id={`${id}-u`} value={input} onChange={(e) => setInput(e.target.value)} className="mono" />
              </Field>
            </div>
            <Button variant="secondary" disabled={!valid} onClick={() => act("Add to the allowlist", "Transfers from or to this wallet pass this rule.", (s) => moduleCalls.allowUser(m.address, t.address, input.trim(), s.address))}>
              Add
            </Button>
          </div>
        )}
        {controls}
      </div>
    );
  }

  if (settings.status === "loading" && !settings.data) return <Loading />;
  if (settings.status === "error") return <ErrorBox error={settings.error} onRetry={settings.reload} />;
  const s = settings.data as Record<string, unknown>;

  const amountAction = (label: string, current: bigint, apply: (v: bigint, signer: Signer) => ReturnType<typeof moduleCalls.allowUser>, testid: string) => (
    <div className="flex flex-wrap items-end gap-2">
      <Field htmlFor={`${id}-a`} label={`New ${label} (tokens)`} error={inputErr}>
        <Input id={`${id}-a`} inputMode="decimal" value={input} onChange={(e) => setInput(e.target.value)} placeholder={fmt(current).replaceAll(",", "")} className="w-48" data-testid={testid} />
      </Field>
      <Button
        variant="secondary"
        disabled={!input}
        onClick={() => {
          try {
            const v = parseAmount(input, t.decimals);
            if (v <= 0n) throw new Error("Enter an amount above zero.");
            setInputErr(null);
            act(`Set the ${label}`, `Changes the ${label} from ${fmt(current)} to ${fmt(v)} tokens.`, (signer) => apply(v, signer));
          } catch (e) {
            setInputErr(e instanceof Error ? e.message : "Enter an amount.");
          }
        }}
      >
        Set
      </Button>
    </div>
  );

  return (
    <div className="space-y-3">
      {confirm.node}
      {kind === "initial_lockup_period" && (
        <>
          <p>
            New tokens are locked for <strong>{String(s.period)}</strong> ledgers (about {duration(Number(s.period))}) after they are minted.
          </p>
          {perm.ok && (
            <div className="flex flex-wrap items-end gap-2">
              <Field htmlFor={`${id}-p`} label="New period (ledgers)" hint="Applies to tokens minted from now on.">
                <Input id={`${id}-p`} inputMode="numeric" value={input} onChange={(e) => setInput(e.target.value.replace(/\D/g, ""))} className="w-40" />
              </Field>
              <Button variant="secondary" disabled={!input} onClick={() => act("Set the lock-up period", `Tokens minted from now on are locked for ${input} ledgers.`, (signer) => moduleCalls.setLockupPeriod(m.address, t.address, Number(input), signer.address))}>
                Set
              </Button>
            </div>
          )}
        </>
      )}
      {kind === "max_balance" && (
        <>
          <p>
            Each identity may hold at most <strong>{fmt(s.max as bigint)}</strong> {t.symbol}, across all its wallets.
          </p>
          {perm.ok && amountAction("maximum balance", s.max as bigint, (v, signer) => moduleCalls.setMaxBalance(m.address, t.address, v, signer.address), "max-balance-input")}
        </>
      )}
      {kind === "supply_limit" && (
        <>
          <p>
            Supply counted by the rule: <strong>{fmt(s.count as bigint)}</strong> of at most <strong>{fmt(s.limit as bigint)}</strong> {t.symbol}.
          </p>
          {perm.ok && amountAction("supply limit", s.limit as bigint, (v, signer) => moduleCalls.setSupplyLimit(m.address, t.address, v, signer.address), "supply-limit-input")}
        </>
      )}
      {kind === "time_transfers_limits" && (
        <>
          <ul className="space-y-1">
            {(s.limits as { duration: number; value: bigint }[]).map((l) => (
              <li key={l.duration} className="flex flex-wrap items-center gap-2">
                At most <strong>{fmt(l.value)}</strong> per {l.duration} ledgers (about {duration(l.duration)}) per identity.
                {perm.ok && (
                  <Button variant="ghost" onClick={() => act("Remove this window", `Removes the ${l.duration}-ledger limit.`, (signer) => moduleCalls.removeTimeTransferLimit(m.address, t.address, l.duration, signer.address))}>
                    Remove
                  </Button>
                )}
              </li>
            ))}
            {(s.limits as unknown[]).length === 0 && <li className="text-slate-600">No windows: no limit.</li>}
          </ul>
          {perm.ok && (
            <div className="flex flex-wrap items-end gap-2">
              <Field htmlFor={`${id}-w`} label="Window (ledgers)" hint="Same window replaces its limit.">
                <Input id={`${id}-w`} inputMode="numeric" value={input2} onChange={(e) => setInput2(e.target.value.replace(/\D/g, ""))} className="w-32" />
              </Field>
              <Field htmlFor={`${id}-v`} label="Limit (tokens)" error={inputErr}>
                <Input id={`${id}-v`} inputMode="decimal" value={input} onChange={(e) => setInput(e.target.value)} className="w-40" />
              </Field>
              <Button
                variant="secondary"
                disabled={!input || !input2}
                onClick={() => {
                  try {
                    const v = parseAmount(input, t.decimals);
                    setInputErr(null);
                    act("Set a time-window limit", `Each identity may send at most ${fmt(v)} per ${input2} ledgers.`, (signer) =>
                      moduleCalls.setTimeTransferLimit(m.address, t.address, { duration: Number(input2), value: v }, signer.address),
                    );
                  } catch (e) {
                    setInputErr(e instanceof Error ? e.message : "Enter an amount.");
                  }
                }}
              >
                Set
              </Button>
            </div>
          )}
        </>
      )}
      {controls}
    </div>
  );
}

function CountryCheck({ module, token, code, fn }: { module: string; token: string; code: number | null; fn: string }) {
  const [result, setResult] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-2">
      <Button
        variant="ghost"
        disabled={code === null}
        onClick={async () => {
          const r = await chain().tryRead<boolean>(module, fn, [sc.address(token), sc.u32(code!)]);
          setResult(r.ok ? (r.value ? "Listed" : "Not listed") : r.message);
        }}
      >
        Check on-chain
      </Button>
      {result && (
        <span className="text-sm" role="status">
          {result}
        </span>
      )}
    </div>
  );
}

function AddModuleCard({ log }: { log: TokenLog | null }) {
  const { discovery, refresh } = useToken();
  const d = discovery.data!;
  const t = d.token!;
  const { address } = useWallet();
  const perm = useAllowed("register_module");
  const id = useId();
  const present = new Set(d.modules.map((m) => m.kind));
  const available = MODULE_KINDS.filter((k) => !present.has(k));
  const [kind, setKind] = useState<ModuleKind | "">("");
  const [config, setConfig] = useState<ModuleConfig | null>(null);
  const [plan, setPlan] = useState<{ steps: PlannedStep[]; summary: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const investors = useMemo(() => (log ? investorsFromLog(log.events) : []), [log]);

  const review = async () => {
    if (!config || !address) return;
    setError(null);
    try {
      // Resume the same module after a refresh: the plan id fixes its address.
      const storeKey = `issuerdesk:add-module:${network.name}:${t.address}:${config.kind}:${address}`;
      const planId = window.localStorage.getItem(storeKey) ?? newDeploymentId();
      window.localStorage.setItem(storeKey, planId);
      let preset: { identityBalances?: { identity: string; balance: bigint }[]; supply?: bigint } | undefined;
      if (config.kind === "supply_limit" && t.totalSupply > 0n) preset = { supply: t.totalSupply };
      if (config.kind === "max_balance" && t.totalSupply > 0n) {
        const byIdentity = new Map<string, bigint>();
        for (const inv of investors) {
          const reg = await readRegistration(chain(), d.identityRegistry!, inv.wallet);
          if (!reg) continue;
          const bal = BigInt(await chain().read<bigint>(t.address, "balance", [sc.address(inv.wallet)]));
          if (bal > 0n) byIdentity.set(reg.identity, (byIdentity.get(reg.identity) ?? 0n) + bal);
        }
        const total = [...byIdentity.values()].reduce((a, b) => a + b, 0n);
        if (total !== t.totalSupply) {
          throw new Error(
            `Existing balances must be loaded into this rule, but the holders found in the log account for ${formatAmount(total, t.decimals)} of ${formatAmount(t.totalSupply, t.decimals)} tokens. Adding it now would make later transfers fail with error 392.`,
          );
        }
        preset = { identityBalances: [...byIdentity.entries()].map(([identity, balance]) => ({ identity, balance })) };
      }
      const p = addModulePlan({
        networkPassphrase: network.networkPassphrase,
        planId,
        config,
        token: t.address,
        compliance: d.compliance!,
        identityRegistry: d.identityRegistry!,
        operator: address,
        ...(preset ? { preset } : {}),
        decimals: t.decimals,
      });
      setPlan({ steps: p.steps, summary: summarizeModule(config, t.decimals) });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Card title="Add a rule">
      {available.length === 0 ? (
        <p className="text-sm text-slate-700">Every rule IssuerDesk knows is already registered.</p>
      ) : (
        <div className="space-y-3">
          <RoleNeeded action="register_module" />
          {!perm.ok && <p className="text-xs text-slate-600">{perm.reason} Your wallet becomes the new module&apos;s admin and manager.</p>}
          <Field htmlFor={`${id}-k`} label="Rule">
            <Select
              id={`${id}-k`}
              value={kind}
              onChange={(e) => {
                const k = e.target.value as ModuleKind | "";
                setKind(k);
                setConfig(k ? defaultModule(k) : null);
                setPlan(null);
              }}
            >
              <option value="">Choose a rule…</option>
              {available.map((k) => (
                <option key={k} value={k}>
                  {MODULES[k].label}
                </option>
              ))}
            </Select>
          </Field>
          {config && (
            <>
              <ModuleConfigForm value={config} onChange={(c) => { setConfig(c); setPlan(null); }} decimals={t.decimals} />
              <Button variant="secondary" onClick={() => void review()} disabled={!perm.ok || validateModule(config).length > 0}>
                Review the transactions
              </Button>
            </>
          )}
          {error && <ErrorBox title="Cannot add this rule yet" error={error} />}
          {plan && (
            <div className="space-y-2 rounded-md border border-slate-200 p-3">
              <p className="text-sm font-medium">Summary: {plan.summary}</p>
              <PlanRunner key={plan.steps.map((s) => s.key).join("|")} steps={plan.steps} startLabel="Sign and add the rule" onComplete={refresh} />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
