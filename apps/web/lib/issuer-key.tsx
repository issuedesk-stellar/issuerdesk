"use client";

import { decryptIssuerKey, encryptIssuerKey, generateIssuerKey, toHex, type IssuerKey, type IssuerKeyFile } from "@issuerdesk/sdk";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import { network } from "./config";
import { downloadText } from "./download";

/**
 * The issuer key signs investors' proofs. It is separate from the admin
 * wallet, held only in memory, and leaves the tab only as a password-
 * encrypted file the user downloads. It is never sent to a server and never
 * written to browser storage.
 */
interface IssuerKeyState {
  key: IssuerKey | null;
  publicKeyHex: string | null;
  generate: () => void;
  load: (file: File, password: string) => Promise<void>;
  download: (password: string) => Promise<void>;
  forget: () => void;
}

const Ctx = createContext<IssuerKeyState | null>(null);

export function IssuerKeyProvider({ children }: { children: ReactNode }) {
  const [key, setKey] = useState<IssuerKey | null>(null);
  const value = useMemo<IssuerKeyState>(
    () => ({
      key,
      publicKeyHex: key ? toHex(key.publicKey) : null,
      generate: () => setKey(generateIssuerKey()),
      load: async (file, password) => {
        const parsed = JSON.parse(await file.text()) as IssuerKeyFile;
        if (parsed.type !== "issuerdesk-issuer-key") throw new Error("This is not an IssuerDesk issuer key file.");
        setKey(await decryptIssuerKey(parsed, password));
      },
      download: async (password) => {
        if (!key) return;
        const file = await encryptIssuerKey(key, password, network.name);
        downloadText(`issuerdesk-issuer-key-${toHex(key.publicKey).slice(0, 8)}.json`, `${JSON.stringify(file, null, 2)}\n`);
      },
      forget: () => setKey(null),
    }),
    [key],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useIssuerKey(): IssuerKeyState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useIssuerKey outside IssuerKeyProvider");
  return ctx;
}
