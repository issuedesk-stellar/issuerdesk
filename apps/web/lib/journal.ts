"use client";

/**
 * A private note per operation (the reason the user typed), kept only in this
 * browser's storage. Contracts do not take a reason, so nothing here goes on
 * chain. Notes are matched to the audit log by transaction hash.
 */
export interface JournalEntry {
  txHash: string;
  token: string;
  action: string;
  reason: string;
  at: string;
}

const KEY = "issuerdesk:journal:v1";

export function readJournal(token?: string): JournalEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const all = JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as JournalEntry[];
    return token ? all.filter((e) => e.token === token) : all;
  } catch {
    return [];
  }
}

export function addJournal(entry: JournalEntry): void {
  const all = readJournal();
  all.push(entry);
  window.localStorage.setItem(KEY, JSON.stringify(all.slice(-1000)));
}
