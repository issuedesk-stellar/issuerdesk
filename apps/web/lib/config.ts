import { RpcChain, networkByName, type LogFile, type NetworkConfig } from "@issuerdesk/sdk";

import demo from "./generated/demo.json";

export const network: NetworkConfig = networkByName(process.env.NEXT_PUBLIC_ISSUERDESK_NETWORK ?? "testnet");

let chainInstance: RpcChain | null = null;
/** One RPC client for the whole app (browser only). */
export function chain(): RpcChain {
  chainInstance ??= new RpcChain(network);
  return chainInstance;
}

export interface DemoInvestor {
  label: string;
  wallet: string;
  identity: string;
  country: number;
  countryName: string;
}

export interface DemoDeployment {
  token: { address: string; name: string; symbol: string; decimals: number };
  deployer: string;
  deployLedger: number | null;
  deployedAt: string;
  contracts: Record<string, unknown>;
  demoInvestors: DemoInvestor[];
  mainFlow: { step: string; hash?: string; result?: string; explorer?: string }[];
}

/** The demo token deployed by scripts/deploy-testnet.sh, from deployments/<network>.json. */
export const demoDeployment = (demo.deployment ?? null) as DemoDeployment | null;
/** The demo token's saved event log, from deployments/<network>-log.json. */
export const demoLog = (demo.log ?? null) as LogFile | null;

export const isDemoToken = (address: string) => demoDeployment?.token.address === address;

export function demoLabel(address: string): string | null {
  return demoDeployment?.demoInvestors.find((i) => i.wallet === address)?.label ?? null;
}
