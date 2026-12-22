/** Network settings. IssuerDesk is testnet-only; `local` exists for tests. */
export interface NetworkConfig {
  /** Short name shown in the UI. */
  name: "testnet" | "local";
  rpcUrl: string;
  networkPassphrase: string;
  friendbotUrl: string;
  /** Block explorer base URL for links, or null when there is none. */
  explorerUrl: string | null;
}

export const TESTNET: NetworkConfig = {
  name: "testnet",
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
  friendbotUrl: "https://friendbot.stellar.org",
  explorerUrl: "https://stellar.expert/explorer/testnet",
};

/** A `stellar/quickstart --local` container, used by CI and local tests. */
export const LOCAL: NetworkConfig = {
  name: "local",
  rpcUrl: "http://localhost:8000/rpc",
  networkPassphrase: "Standalone Network ; February 2017",
  friendbotUrl: "http://localhost:8000/friendbot",
  explorerUrl: null,
};

export function networkByName(name: string): NetworkConfig {
  if (name === "testnet") return TESTNET;
  if (name === "local") return LOCAL;
  throw new Error(`Unknown network "${name}". IssuerDesk supports "testnet" and "local" only.`);
}

export function explorerLink(
  network: NetworkConfig,
  kind: "contract" | "tx" | "account",
  id: string,
): string | null {
  if (!network.explorerUrl) return null;
  return `${network.explorerUrl}/${kind}/${id}`;
}

/** Ledgers close about every 5 seconds; 17 280 ledgers is about one day. */
export const LEDGERS_PER_DAY = 17_280;
export const SECONDS_PER_LEDGER = 5;
