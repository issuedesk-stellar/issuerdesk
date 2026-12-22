import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { Keypair } from "@stellar/stellar-sdk";

/**
 * Local keys for scripted testnet runs, kept in `.issuerdesk/<network>/keys.json`
 * (git-ignored, file mode 0600). Never use these keys outside testnet.
 */
export interface KeyStore {
  path: string;
  get(name: string): Keypair;
  has(name: string): boolean;
  set(name: string, keypair: Keypair): void;
}

export function openKeyStore(root: string, network: string): KeyStore {
  const path = join(root, ".issuerdesk", network, "keys.json");
  const data: Record<string, string> = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  const save = () => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
  };
  return {
    path,
    has: (name) => name in data,
    get(name) {
      if (!(name in data)) {
        data[name] = Keypair.random().secret();
        save();
      }
      return Keypair.fromSecret(data[name]!);
    },
    set(name, keypair) {
      data[name] = keypair.secret();
      save();
    },
  };
}
