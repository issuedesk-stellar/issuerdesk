"use client";

import { ACTION_REQUIREMENTS, canPerform, describeRequirement, type Action } from "@issuerdesk/sdk";

import { useToken, type WalletRoles } from "@/lib/token";
import { useWallet } from "@/lib/wallet";

import { Badge } from "./ui";

/** Whether the connected wallet may perform `action` (optionally on a given module). */
export function allowed(roles: WalletRoles | null | undefined, action: Action, module?: string): boolean {
  if (!roles) return false;
  if (module) {
    const req = ACTION_REQUIREMENTS[action];
    if (req.kind === "manager" && req.contract === "module") return !!roles.moduleManager[module];
    if (req.kind === "admin" && req.contract === "module") return !!roles.moduleAdmin[module];
  }
  return canPerform(roles, action);
}

export function useAllowed(action: Action, module?: string): { ok: boolean; reason: string | null; loading: boolean } {
  const { address } = useWallet();
  const { roles } = useToken();
  const text = describeRequirement(ACTION_REQUIREMENTS[action]);
  if (!address) return { ok: false, reason: `Connect a wallet. ${text}`, loading: false };
  if (roles.status === "loading") return { ok: false, reason: "Checking your roles…", loading: true };
  const ok = allowed(roles.data, action, module);
  return { ok, reason: ok ? null : `Your wallet does not have this role. ${text}`, loading: false };
}

/** Shows which role an action needs and whether the connected wallet has it. */
export function RoleNeeded({ action, module }: { action: Action; module?: string }) {
  const { address } = useWallet();
  const { ok, loading } = useAllowed(action, module);
  const text = describeRequirement(ACTION_REQUIREMENTS[action]);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-slate-700">
      {text}
      {address && !loading && <Badge tone={ok ? "green" : "red"}>{ok ? "You have it" : "You don't have it"}</Badge>}
    </span>
  );
}
