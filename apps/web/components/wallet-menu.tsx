"use client";

import { shortAddress } from "@issuerdesk/sdk";
import { useEffect, useRef, useState } from "react";

import { downloadText } from "@/lib/download";
import { network } from "@/lib/config";
import { useWallet } from "@/lib/wallet";

import { Button, Input, Notice } from "./ui";
import { WalletBalances } from "./wallet-balances";

export function WalletMenu() {
  const w = useWallet();
  const [open, setOpen] = useState(false);
  const [secret, setSecret] = useState("");
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    panel.current?.querySelector<HTMLElement>("button, input")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="relative">
      <Button variant={w.address ? "secondary" : "primary"} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog" data-testid="wallet-button">
        {w.address ? (
          <>
            <span className="mono">{shortAddress(w.address)}</span>
            <span className="sr-only">wallet menu</span>
          </>
        ) : (
          "Connect wallet"
        )}
      </Button>
      {open && (
        <div ref={panel} role="dialog" aria-label="Wallet" className="absolute right-0 z-30 mt-2 w-[min(92vw,24rem)] space-y-3 rounded-lg border border-slate-200 bg-white p-4 shadow-lg">
          {w.address ? (
            <>
              <p className="text-sm">
                Connected {w.kind === "memory" ? "testnet key (in this tab only)" : "browser wallet"}:
              </p>
              <p className="mono text-xs" data-testid="wallet-address">
                {w.address}
              </p>
              <WalletBalances />
              {w.kind === "memory" && w.memorySecret && (
                <Notice tone="warn">
                  This key exists only in this tab and is gone when you close or reload it. Download it if you want to keep using this account.
                  <Button
                    variant="secondary"
                    className="mt-2 w-full"
                    onClick={() => downloadText(`issuerdesk-${network.name}-key-${w.address!.slice(0, 6)}.json`, `${JSON.stringify({ network: network.name, publicKey: w.address, secret: w.memorySecret, note: "Testnet key. Never use it with real funds." }, null, 2)}\n`)}
                  >
                    Download key
                  </Button>
                </Notice>
              )}
              <Button variant="secondary" className="w-full" onClick={() => void w.disconnect().then(() => setOpen(false))}>
                Disconnect
              </Button>
            </>
          ) : (
            <>
              <Button className="w-full" onClick={() => void w.connectBrowser().then(() => setOpen(false))} busy={w.connecting}>
                Connect a browser wallet
              </Button>
              <div className="border-t border-slate-200 pt-3">
                <p className="mb-2 text-sm font-medium">Or use a testnet key in this tab</p>
                <Button variant="secondary" className="w-full" onClick={() => void w.createMemoryKey().then(() => setOpen(false))} busy={w.connecting} data-testid="create-memory-key">
                  Create and fund a new testnet key
                </Button>
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    w.useSecret(secret);
                    setSecret("");
                  }}
                >
                  <label htmlFor="secret-input" className="sr-only">
                    Testnet secret key
                  </label>
                  <Input id="secret-input" type="password" autoComplete="off" placeholder="Paste a testnet secret (S...)" value={secret} onChange={(e) => setSecret(e.target.value)} data-testid="secret-input" />
                  <Button type="submit" variant="secondary" disabled={!secret}>
                    Use
                  </Button>
                </form>
                <p className="mt-2 text-xs text-slate-600">Keys stay in memory in this tab. They are never sent to a server or saved in the browser. Testnet only.</p>
              </div>
            </>
          )}
          {w.error && (
            <p role="alert" className="text-sm text-red-700">
              {w.error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
