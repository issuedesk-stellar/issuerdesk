"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { use, type ReactNode } from "react";

import { Address } from "@/components/address";
import { Badge, ErrorBox, Loading, cx } from "@/components/ui";
import { isDemoToken } from "@/lib/config";
import { TokenProvider, useToken } from "@/lib/token";

const TABS = [
  ["", "Overview"],
  ["/investors", "Investors"],
  ["/rules", "Rules"],
  ["/check", "Check a transfer"],
  ["/operations", "Operations"],
  ["/log", "Log"],
] as const;

export default function TokenLayout({ params, children }: { params: Promise<{ id: string }>; children: ReactNode }) {
  const { id } = use(params);
  return (
    <TokenProvider id={id}>
      <TokenFrame id={id}>{children}</TokenFrame>
    </TokenProvider>
  );
}

function TokenFrame({ id, children }: { id: string; children: ReactNode }) {
  const path = usePathname();
  const { discovery } = useToken();
  const d = discovery.data;
  const base = `/token/${id}`;
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold" data-testid="token-title">
            {d?.token ? `${d.token.name} (${d.token.symbol})` : "Token"}
          </h1>
          {isDemoToken(id) && <Badge tone="blue">Demo token, made-up data</Badge>}
          {d?.token?.paused && <Badge tone="red">Paused</Badge>}
        </div>
        <Address value={id} full />
      </div>
      <nav aria-label="Token sections" className="-mx-4 overflow-x-auto border-b border-slate-200 px-4">
        <ul className="flex min-w-max gap-1">
          {TABS.map(([suffix, label]) => {
            const href = `${base}${suffix}`;
            const active = suffix === "" ? path === base : path.startsWith(href);
            return (
              <li key={suffix}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cx("block border-b-2 px-3 py-2 text-sm", active ? "border-brand-600 font-medium text-brand-900" : "border-transparent text-slate-600 hover:text-slate-900")}
                >
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {discovery.status === "loading" && !d && <Loading label="Finding the token's contracts…" />}
      {discovery.status === "error" && !d && <ErrorBox title="Could not read this token" error={discovery.error} onRetry={discovery.reload} />}
      {d && !d.token && <ErrorBox title="Not a regulated token" error={d.findings[0]?.detail ?? "No SEP-57 token at this address."} />}
      {d?.token && children}
    </div>
  );
}
