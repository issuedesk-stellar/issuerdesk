"use client";

import { MODULES, duration, formatAmount, isWalletAddress, parseAmount, validateModule, type ModuleConfig, type ModuleKind } from "@issuerdesk/sdk";
import { useId, useState } from "react";

import { Button, Field, Input } from "./ui";

/** Default settings for a newly chosen module. */
export function defaultModule(kind: ModuleKind): ModuleConfig {
  switch (kind) {
    case "country_allow":
      return { kind, countries: [] };
    case "country_restrict":
      return { kind, countries: [] };
    case "transfer_allow":
      return { kind, users: [] };
    case "initial_lockup_period":
      return { kind, ledgers: 17_280 };
    case "max_balance":
      return { kind, max: parseAmount("10000").toString() };
    case "supply_limit":
      return { kind, limit: parseAmount("1000000").toString() };
    case "time_transfers_limits":
      return { kind, limits: [{ duration: 17_280, value: parseAmount("10000").toString() }] };
  }
}

export function parseCountries(text: string): number[] | null {
  const parts = text.split(/[\s,]+/).filter(Boolean);
  const nums = parts.map(Number);
  if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > 999)) return null;
  return [...new Set(nums)];
}

/** Settings form for one module kind. Calls onChange with a valid config or null. */
export function ModuleConfigForm({ value, onChange, decimals = 7 }: { value: ModuleConfig; onChange: (v: ModuleConfig) => void; decimals?: number }) {
  const id = useId();
  const info = MODULES[value.kind];
  const problems = validateModule(value);
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-700">{info.description}</p>
      <ModuleFields id={id} value={value} onChange={onChange} decimals={decimals} />
      <p className="text-xs text-slate-600">If left empty: {info.emptyBehaviour}</p>
      {problems.length > 0 && (
        <ul className="text-xs text-red-700" role="alert">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AmountInput({ id, label, units, onChange, decimals, hint }: { id: string; label: string; units: string; onChange: (units: string) => void; decimals: number; hint?: string }) {
  const [text, setText] = useState(() => formatAmount(BigInt(units), decimals).replaceAll(",", ""));
  const [err, setErr] = useState<string | null>(null);
  return (
    <Field htmlFor={id} label={label} error={err} hint={hint}>
      <Input
        id={id}
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          try {
            onChange(parseAmount(e.target.value, decimals).toString());
            setErr(null);
          } catch (x) {
            setErr(x instanceof Error ? x.message : "Enter an amount.");
          }
        }}
      />
    </Field>
  );
}

function ModuleFields({ id, value, onChange, decimals }: { id: string; value: ModuleConfig; onChange: (v: ModuleConfig) => void; decimals: number }) {
  const [countryText, setCountryText] = useState(value.kind === "country_allow" || value.kind === "country_restrict" ? value.countries.join(", ") : "");
  const [user, setUser] = useState("");
  switch (value.kind) {
    case "country_allow":
    case "country_restrict": {
      const bad = countryText.trim() !== "" && parseCountries(countryText) === null;
      return (
        <Field htmlFor={`${id}-c`} label={value.kind === "country_allow" ? "Allowed countries" : "Restricted countries"} hint="Numeric ISO 3166-1 codes separated by commas, e.g. 840, 276." error={bad ? "Use numbers from 1 to 999." : null}>
          <Input
            id={`${id}-c`}
            value={countryText}
            onChange={(e) => {
              setCountryText(e.target.value);
              const c = parseCountries(e.target.value);
              if (c) onChange({ ...value, countries: c });
            }}
            data-testid={`countries-${value.kind}`}
          />
        </Field>
      );
    }
    case "transfer_allow":
      return (
        <div className="space-y-2">
          <ul className="space-y-1 text-sm">
            {value.users.map((u) => (
              <li key={u} className="flex items-center gap-2">
                <span className="mono text-xs">{u}</span>
                <Button variant="ghost" onClick={() => onChange({ ...value, users: value.users.filter((x) => x !== u) })} aria-label={`Remove ${u}`}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Field htmlFor={`${id}-u`} label="Add a wallet to the allowlist" error={user && !isWalletAddress(user.trim()) ? "Enter a G... or C... address." : null}>
                <Input id={`${id}-u`} value={user} onChange={(e) => setUser(e.target.value)} className="mono" placeholder="G..." />
              </Field>
            </div>
            <Button
              variant="secondary"
              disabled={!isWalletAddress(user.trim()) || value.users.includes(user.trim())}
              onClick={() => {
                onChange({ ...value, users: [...value.users, user.trim()] });
                setUser("");
              }}
            >
              Add
            </Button>
          </div>
        </div>
      );
    case "initial_lockup_period":
      return (
        <Field htmlFor={`${id}-l`} label="Lock-up period (ledgers)" hint={`About ${duration(value.ledgers)} at 5 seconds per ledger. 17,280 ledgers is about one day.`}>
          <Input id={`${id}-l`} inputMode="numeric" value={String(value.ledgers)} onChange={(e) => onChange({ ...value, ledgers: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
        </Field>
      );
    case "max_balance":
      return <AmountInput id={`${id}-m`} label="Maximum balance per identity (tokens)" units={value.max} decimals={decimals} onChange={(max) => onChange({ ...value, max })} />;
    case "supply_limit":
      return <AmountInput id={`${id}-s`} label="Maximum total supply (tokens)" units={value.limit} decimals={decimals} onChange={(limit) => onChange({ ...value, limit })} />;
    case "time_transfers_limits":
      return (
        <div className="space-y-3">
          {value.limits.map((l, i) => (
            <div key={i} className="grid items-end gap-2 sm:grid-cols-[1fr,1fr,auto]">
              <Field htmlFor={`${id}-d${i}`} label="Window (ledgers)" hint="17,280 ≈ 1 day">
                <Input
                  id={`${id}-d${i}`}
                  inputMode="numeric"
                  value={String(l.duration)}
                  onChange={(e) => onChange({ ...value, limits: value.limits.map((x, j) => (j === i ? { ...x, duration: Number(e.target.value.replace(/\D/g, "")) || 0 } : x)) })}
                />
              </Field>
              <AmountInput
                id={`${id}-v${i}`}
                label="Limit (tokens)"
                units={l.value}
                decimals={decimals}
                onChange={(v) => onChange({ ...value, limits: value.limits.map((x, j) => (j === i ? { ...x, value: v } : x)) })}
              />
              <Button variant="ghost" onClick={() => onChange({ ...value, limits: value.limits.filter((_, j) => j !== i) })} disabled={value.limits.length <= 1}>
                Remove
              </Button>
            </div>
          ))}
          <Button variant="secondary" onClick={() => onChange({ ...value, limits: [...value.limits, { duration: 120_960, value: parseAmount("50000").toString() }] })} disabled={value.limits.length >= 8}>
            Add a window
          </Button>
        </div>
      );
  }
}
