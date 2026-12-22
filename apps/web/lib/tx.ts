"use client";

import { ContractCallError, errorInfo, parseContractErrorCode, toOperation, type Call, type Signer, type TxResult } from "@issuerdesk/sdk";

import { chain } from "./config";

/** Submits one contract call (one call per transaction) and turns failures into plain messages. */
export async function submitCall(signer: Signer, call: Call): Promise<TxResult> {
  try {
    return await chain().submit(signer, toOperation(call));
  } catch (e) {
    throw new Error(explainError(e));
  }
}

export function explainError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const code = parseContractErrorCode(msg);
  if (code !== null) {
    const info = errorInfo(code);
    return `${info.meaning} (${info.name}, error ${code})`;
  }
  if (/User declined|rejected|denied/i.test(msg)) return "The wallet declined to sign.";
  if (e instanceof ContractCallError) return msg;
  return msg.length > 300 ? `${msg.slice(0, 300)}…` : msg;
}

/** Simulates one call as `address` and phrases the outcome for a confirm dialog. */
export async function simulateCall(address: string, call: Call): Promise<{ ok: boolean; message: string }> {
  const r = await chain().simulate(address, toOperation(call));
  if (r.ok) return { ok: true, message: "it would succeed." };
  return { ok: false, message: explainError(new Error(r.message)) };
}
