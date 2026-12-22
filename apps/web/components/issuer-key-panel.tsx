"use client";

import { sc, toHex } from "@issuerdesk/sdk";
import { useId, useState } from "react";

import { chain } from "@/lib/config";
import { useIssuerKey } from "@/lib/issuer-key";
import { useAsync } from "@/lib/use-async";

import { Badge, Button, Field, Input, Notice } from "./ui";

/** Generate, load or download the issuer key, and show whether a claim issuer allows it. */
export function IssuerKeyPanel({ claimIssuer, registry, topics }: { claimIssuer?: string; registry?: string; topics?: number[] }) {
  const k = useIssuerKey();
  const id = useId();
  const [password, setPassword] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const allowed = useAsync(async () => {
    if (!k.key || !claimIssuer || !registry || !topics?.length) return null;
    const out: Record<number, boolean> = {};
    for (const t of topics) {
      const r = await chain().tryRead<boolean>(claimIssuer, "is_key_allowed", [sc.bytes(k.key.publicKey), sc.address(registry), sc.u32(t)]);
      out[t] = r.ok && r.value;
    }
    return out;
  }, [k.publicKeyHex, claimIssuer, registry, topics?.join(",")]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setPassword("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-700">
        The issuer key signs investors&apos; proofs. It is separate from your wallet, kept only in this tab&apos;s memory, and never sent anywhere. Save it as an encrypted file to use
        it again.
      </p>
      {k.key ? (
        <>
          <p>
            Issuer key loaded: <span className="mono text-xs">{toHex(k.key.publicKey)}</span>
          </p>
          {allowed.data && (
            <ul className="space-y-1">
              {Object.entries(allowed.data).map(([t, ok]) => (
                <li key={t}>
                  Topic {t}: {ok ? <Badge tone="green">Allowed by the claim issuer</Badge> : <Badge tone="red">Not allowed by this token&apos;s claim issuer</Badge>}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-48 flex-1">
              <Field htmlFor={`${id}-pw`} label="Password for the key file" hint="At least 8 characters. The file is encrypted with it (PBKDF2 + AES-GCM).">
                <Input id={`${id}-pw`} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
            </div>
            <Button variant="secondary" onClick={() => void act(() => k.download(password))} disabled={password.length < 8} busy={busy}>
              Download encrypted key
            </Button>
            <Button variant="ghost" onClick={k.forget}>
              Forget key
            </Button>
          </div>
        </>
      ) : (
        <div className="space-y-3">
          <Button variant="secondary" onClick={k.generate} data-testid="generate-issuer-key">
            Generate a new issuer key (testnet)
          </Button>
          <div className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3">
            <Field htmlFor={`${id}-file`} label="Or load a saved key file">
              <input id={`${id}-file`} type="file" accept="application/json,.json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block text-sm" />
            </Field>
            <Field htmlFor={`${id}-lpw`} label="Password">
              <Input id={`${id}-lpw`} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Button variant="secondary" onClick={() => void act(() => k.load(file!, password))} disabled={!file || !password} busy={busy}>
              Load
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {k.key && allowed.data && Object.values(allowed.data).some((v) => !v) && (
        <Notice tone="warn">Proofs signed with this key will be refused. Load the key the token was deployed with, or ask the claim issuer&apos;s owner to allow it.</Notice>
      )}
    </div>
  );
}
