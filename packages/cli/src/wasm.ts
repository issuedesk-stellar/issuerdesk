import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { WASM, type WasmSource } from "@issuerdesk/sdk";

/** Reads the exact WASM files whose hashes the SDK records. */
export const nodeWasm: WasmSource = async (kind) => {
  const url = import.meta.resolve(`@issuerdesk/sdk/wasm/${WASM[kind].file}`);
  return new Uint8Array(await readFile(fileURLToPath(url)));
};
