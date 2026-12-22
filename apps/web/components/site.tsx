import Link from "next/link";

import { network } from "@/lib/config";

import { WalletMenu } from "./wallet-menu";

export function Header() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-lg font-semibold text-brand-900">
            IssuerDesk
          </Link>
          <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900" data-testid="network-badge">
            {network.name === "testnet" ? "Testnet" : "Local network"}, unaudited
          </span>
        </div>
        <nav aria-label="Main" className="flex flex-wrap items-center gap-1 text-sm">
          <Link href="/deploy" className="rounded px-2 py-1.5 hover:bg-slate-100">
            Deploy
          </Link>
          <Link href="/docs" className="rounded px-2 py-1.5 hover:bg-slate-100">
            Docs
          </Link>
          <WalletMenu />
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-12 border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-6xl space-y-2 px-4 py-6 text-xs text-slate-600">
        <p>
          <strong>Testnet, unaudited.</strong> IssuerDesk runs on the Stellar {network.name === "testnet" ? "testnet" : "local network"} only. The contracts are the OpenZeppelin
          stellar-contracts v0.8.0 examples, which have not been audited for this use.
        </p>
        <p>
          This is software, not legal advice. Using it does not make a token legally compliant. Rules you configure here are enforced by code exactly as written; whether
          they match your legal obligations is for you and your advisers to decide.
        </p>
        <p>IssuerDesk collects no names, documents or birth dates, and keeps no personal data. Everything you send to the network is public.</p>
      </div>
    </footer>
  );
}
