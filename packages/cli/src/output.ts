/* Console helpers. */
export const log = (msg = "") => process.stdout.write(`${msg}\n`);
export const warn = (msg: string) => process.stderr.write(`${msg}\n`);

export function jsonReplacer(_key: string, value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Uint8Array) return Buffer.from(value).toString("hex");
  return value;
}

export function toJson(value: unknown): string {
  return `${JSON.stringify(value, jsonReplacer, 2)}\n`;
}

export function repoRoot(): string {
  return process.env.ISSUERDESK_ROOT ?? process.cwd();
}
