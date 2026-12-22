"use client";

import { keypairSigner, type Signer } from "@issuerdesk/sdk";
import { Keypair } from "@stellar/stellar-sdk";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import { chain, network } from "./config";

/**
 * The connected wallet. Either a browser wallet through Stellar Wallets Kit,
 * or a testnet key held only in this tab's memory (generated here or pasted),
 * which is never sent anywhere or written to browser storage.
 */
export type WalletKind = "browser" | "memory";

interface WalletState {
  address: string | null;
  kind: WalletKind | null;
  signer: Signer | null;
  /** Secret of an in-memory key, so the user can download it. Null for browser wallets. */
  memorySecret: string | null;
  connecting: boolean;
  error: string | null;
  connectBrowser: () => Promise<void>;
  /** Generates a fresh testnet key and funds it with Friendbot. */
  createMemoryKey: () => Promise<void>;
  useSecret: (secret: string) => void;
  disconnect: () => Promise<void>;
}

const WalletContext = createContext<WalletState | null>(null);

let kitReady: Promise<typeof import("@creit.tech/stellar-wallets-kit")> | null = null;
async function kit() {
  kitReady ??= (async () => {
    const mod = await import("@creit.tech/stellar-wallets-kit");
    const { defaultModules } = await import("@creit.tech/stellar-wallets-kit/modules/utils");
    mod.StellarWalletsKit.init({
      modules: defaultModules(),
      network: network.networkPassphrase as never,
      authModal: { hideUnsupportedWallets: false, showInstallLabel: true },
    });
    return mod;
  })();
  return kitReady;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [kind, setKind] = useState<WalletKind | null>(null);
  const [signer, setSigner] = useState<Signer | null>(null);
  const [memorySecret, setMemorySecret] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setMemory = useCallback((kp: Keypair) => {
    setAddress(kp.publicKey());
    setKind("memory");
    setSigner(keypairSigner(kp));
    setMemorySecret(kp.secret());
  }, []);

  const connectBrowser = useCallback(async () => {
    setConnecting(true);
    setError(null);
    try {
      const { StellarWalletsKit } = await kit();
      const { address: a } = await StellarWalletsKit.authModal();
      const s: Signer = {
        address: a,
        async signTransaction(xdr, opts) {
          const res = await StellarWalletsKit.signTransaction(xdr, { networkPassphrase: opts.networkPassphrase, address: a });
          return res.signedTxXdr;
        },
      };
      setAddress(a);
      setKind("browser");
      setSigner(s);
      setMemorySecret(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The wallet did not connect.");
    } finally {
      setConnecting(false);
    }
  }, []);

  const createMemoryKey = useCallback(async () => {
    setConnecting(true);
    setError(null);
    try {
      const kp = Keypair.random();
      await chain().fund(kp.publicKey());
      setMemory(kp);
    } catch (e) {
      setError(`Friendbot could not fund the new key: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setConnecting(false);
    }
  }, [setMemory]);

  const useSecret = useCallback(
    (secret: string) => {
      setError(null);
      try {
        setMemory(Keypair.fromSecret(secret.trim()));
      } catch {
        setError("That is not a valid Stellar secret key (S...).");
      }
    },
    [setMemory],
  );

  const disconnect = useCallback(async () => {
    if (kind === "browser") {
      try {
        const { StellarWalletsKit } = await kit();
        await StellarWalletsKit.disconnect();
      } catch {
        // The wallet may already be gone; local state is cleared anyway.
      }
    }
    setAddress(null);
    setKind(null);
    setSigner(null);
    setMemorySecret(null);
  }, [kind]);

  const value = useMemo(
    () => ({ address, kind, signer, memorySecret, connecting, error, connectBrowser, createMemoryKey, useSecret, disconnect }),
    [address, kind, signer, memorySecret, connecting, error, connectBrowser, createMemoryKey, useSecret, disconnect],
  );
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletState {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet outside WalletProvider");
  return ctx;
}
