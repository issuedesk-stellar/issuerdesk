"use client";

import {
  discoverToken,
  getAdmin,
  hasManagerRole,
  isContractId,
  readRoles,
  type RoleSet,
  type TokenDiscovery,
} from "@issuerdesk/sdk";
import { createContext, useContext, type ReactNode } from "react";

import { chain } from "./config";
import { useAsync, type AsyncState } from "./use-async";
import { useWallet } from "./wallet";

export interface WalletRoles extends RoleSet {
  /** Modules (by address) on which the wallet holds the manager role. */
  moduleManager: Record<string, boolean>;
  /** Modules (by address) whose admin is the wallet. */
  moduleAdmin: Record<string, boolean>;
}

interface TokenState {
  id: string;
  discovery: AsyncState<TokenDiscovery> & { reload: () => void };
  roles: AsyncState<WalletRoles | null> & { reload: () => void };
  /** Reloads discovery and roles, e.g. after a transaction. */
  refresh: () => void;
}

const TokenContext = createContext<TokenState | null>(null);

export function TokenProvider({ id, children }: { id: string; children: ReactNode }) {
  const { address } = useWallet();
  const discovery = useAsync(async () => {
    if (!isContractId(id)) throw new Error("This is not a contract address. Token addresses start with C and have 56 characters.");
    return discoverToken(chain(), id);
  }, [id]);
  const d = discovery.data;
  const roles = useAsync(async (): Promise<WalletRoles | null> => {
    if (!address || !d?.token || !d.compliance || !d.claimTopicsAndIssuers || !d.identityRegistry) return null;
    const base = await readRoles(
      chain(),
      {
        token: d.token.address,
        compliance: d.compliance,
        claimTopicsAndIssuers: d.claimTopicsAndIssuers,
        identityRegistry: d.identityRegistry,
        claimIssuers: d.issuers,
      },
      address,
    );
    const moduleManager: Record<string, boolean> = {};
    const moduleAdmin: Record<string, boolean> = {};
    await Promise.all(
      d.modules.map(async (m) => {
        moduleManager[m.address] = await hasManagerRole(chain(), m.address, address);
        moduleAdmin[m.address] = (await getAdmin(chain(), m.address)) === address;
      }),
    );
    return { ...base, moduleManager, moduleAdmin };
  }, [address, d]);
  const refresh = () => {
    discovery.reload();
  };
  return <TokenContext.Provider value={{ id, discovery, roles, refresh }}>{children}</TokenContext.Provider>;
}

export function useToken(): TokenState {
  const ctx = useContext(TokenContext);
  if (!ctx) throw new Error("useToken outside TokenProvider");
  return ctx;
}
