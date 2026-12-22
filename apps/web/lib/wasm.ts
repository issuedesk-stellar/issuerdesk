import { WASM, type WasmSource } from "@issuerdesk/sdk";

/**
 * Fetches the contract code the SDK records hashes for. The files are served
 * from public/wasm (copied from packages/sdk/wasm) and checked against the
 * recorded hash before upload.
 */
export const browserWasm: WasmSource = async (kind) => {
  const res = await fetch(`/wasm/${WASM[kind].file}`);
  if (!res.ok) throw new Error(`Could not load the ${kind} contract code (${res.status}).`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
  if (hex !== WASM[kind].sha256) throw new Error(`The ${kind} contract code does not match its recorded hash; refusing to upload it.`);
  return bytes;
};
