/**
 * Token amounts are i128 integers with a fixed number of decimals (7 for the
 * RWA example token, USDC and XLM). They are always `bigint`; floating point
 * is never used for money.
 */
export const DEFAULT_DECIMALS = 7;

export const I128_MAX = (1n << 127n) - 1n;

/** Parses a decimal string such as "12.5" into base units. Throws on bad input. */
export function parseAmount(input: string, decimals: number = DEFAULT_DECIMALS): bigint {
  const text = input.trim().replace(/[_,\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(text)) {
    throw new Error(`"${input}" is not a positive decimal number.`);
  }
  const [whole = "0", frac = ""] = text.split(".");
  if (frac.length > decimals) {
    throw new Error(`"${input}" has more than ${decimals} decimal places.`);
  }
  const units = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, "0") || "0");
  if (units > I128_MAX) throw new Error(`"${input}" is too large.`);
  return units;
}

/** Formats base units as a decimal string, trimming trailing zeros. */
export function formatAmount(units: bigint, decimals: number = DEFAULT_DECIMALS): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const frac = (abs % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  const wholeText = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${wholeText}${frac ? `.${frac}` : ""}`;
}
