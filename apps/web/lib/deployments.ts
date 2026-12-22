"use client";

import type { DeployConfig } from "@issuerdesk/sdk";

import { network } from "./config";

/**
 * Deployments started in this browser. Only settings and transaction hashes
 * are stored (no keys): every address follows from the settings, and the
 * runner checks the network before each step, so a stored record is enough
 * to resume without deploying anything twice.
 */
export interface SavedDeployment {
  config: DeployConfig;
  token: string;
  startedAt: string;
  completedAt?: string;
  txs: Record<string, string>;
}

const key = () => `issuerdesk:deployments:v1:${network.name}`;

export function readDeployments(): SavedDeployment[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(window.localStorage.getItem(key()) ?? "[]") as SavedDeployment[];
  } catch {
    return [];
  }
}

export function saveDeployment(d: SavedDeployment): void {
  const all = readDeployments().filter((x) => x.config.deploymentId !== d.config.deploymentId);
  all.unshift(d);
  window.localStorage.setItem(key(), JSON.stringify(all.slice(0, 50)));
}

export function updateDeployment(id: string, change: (d: SavedDeployment) => SavedDeployment): void {
  const d = readDeployments().find((x) => x.config.deploymentId === id);
  if (d) saveDeployment(change(d));
}

export function forgetDeployment(id: string): void {
  window.localStorage.setItem(key(), JSON.stringify(readDeployments().filter((x) => x.config.deploymentId !== id)));
}
