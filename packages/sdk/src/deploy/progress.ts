import type { DeployConfig } from "./config.js";

/**
 * Saved locally so a deployment can be resumed after a refresh. The chain is
 * the source of truth for what is done; this only remembers the settings and
 * the transaction hashes already seen.
 */
export interface DeployProgress {
  config: DeployConfig;
  startedAt: string;
  transactions: Record<string, string>;
}

export interface ProgressStore {
  load(): Promise<DeployProgress | null>;
  save(progress: DeployProgress): Promise<void>;
  clear(): Promise<void>;
}

export function memoryProgressStore(initial: DeployProgress | null = null): ProgressStore {
  let value = initial;
  return {
    load: async () => value,
    save: async (p) => {
      value = structuredClone(p);
    },
    clear: async () => {
      value = null;
    },
  };
}
