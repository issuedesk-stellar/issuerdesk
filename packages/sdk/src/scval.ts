import { Address, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";

/** Builders for the argument types the RWA contracts use. */
export const sc = {
  address: (value: string): xdr.ScVal => Address.fromString(value).toScVal(),
  u32: (value: number): xdr.ScVal => xdr.ScVal.scvU32(value),
  u64: (value: bigint): xdr.ScVal => nativeToScVal(value, { type: "u64" }),
  i128: (value: bigint): xdr.ScVal => nativeToScVal(value, { type: "i128" }),
  bool: (value: boolean): xdr.ScVal => xdr.ScVal.scvBool(value),
  string: (value: string): xdr.ScVal => nativeToScVal(value, { type: "string" }),
  symbol: (value: string): xdr.ScVal => xdr.ScVal.scvSymbol(value),
  bytes: (value: Uint8Array): xdr.ScVal => xdr.ScVal.scvBytes(value as never),
  void: (): xdr.ScVal => xdr.ScVal.scvVoid(),
  vec: (items: xdr.ScVal[]): xdr.ScVal => xdr.ScVal.scvVec(items),
  u32Vec: (values: number[]): xdr.ScVal => xdr.ScVal.scvVec(values.map((v) => xdr.ScVal.scvU32(v))),
  addressVec: (values: string[]): xdr.ScVal => xdr.ScVal.scvVec(values.map((v) => Address.fromString(v).toScVal())),
  /** A `#[contracttype]` enum unit variant, encoded as `vec![symbol]`. */
  unitEnum: (variant: string): xdr.ScVal => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(variant)]),
  /** A `#[contracttype]` struct: a map with symbol keys in sorted order. */
  struct: (fields: Record<string, xdr.ScVal>): xdr.ScVal =>
    xdr.ScVal.scvMap(
      Object.keys(fields)
        .sort()
        .map((key) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val: fields[key]! })),
    ),
};

export type ComplianceHook = "Transferred" | "Created" | "Destroyed";
export const COMPLIANCE_HOOKS: ComplianceHook[] = ["Transferred", "Created", "Destroyed"];

export type CountryRelation =
  | { party: "Individual"; type: "Residence" | "Citizenship" | "SourceOfFunds" | "TaxResidency"; code: number }
  | { party: "Organization"; type: "Incorporation" | "OperatingJurisdiction" | "TaxJurisdiction" | "SourceOfFunds"; code: number };

/** `CountryData { country: CountryRelation, metadata: None }` as the registry expects it. */
export function countryDataScVal(relation: CountryRelation): xdr.ScVal {
  if (!Number.isInteger(relation.code) || relation.code < 1 || relation.code > 999) {
    throw new Error(`Country code ${relation.code} is not an ISO 3166-1 numeric code (1-999).`);
  }
  return sc.struct({
    country: sc.vec([sc.symbol(relation.party), sc.vec([sc.symbol(relation.type), sc.u32(relation.code)])]),
    metadata: sc.void(),
  });
}

/** Decodes a `CountryData` value read from the registry. */
export function decodeCountryData(value: unknown): CountryRelation | null {
  const v = value as { country?: unknown[] } | null;
  if (!v || !Array.isArray(v.country) || v.country.length < 2) return null;
  const party = v.country[0] as string;
  const inner = v.country[1] as unknown[];
  if (!Array.isArray(inner) || inner.length < 2) return null;
  const type = inner[0] as string;
  const code = Number(inner[inner.length - 1]);
  if (party !== "Individual" && party !== "Organization") return null;
  return { party, type, code } as CountryRelation;
}

export function transferLimitScVal(limit: { duration: number; value: bigint }): xdr.ScVal {
  return sc.struct({ limit_duration: sc.u32(limit.duration), limit_value: sc.i128(limit.value) });
}

export function native<T = unknown>(value: xdr.ScVal): T {
  return scValToNative(value) as T;
}
