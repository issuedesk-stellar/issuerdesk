import { Address, StrKey } from "@stellar/stellar-sdk";

export type AddressKind = "account" | "contract" | "muxedAccount" | "muxedContract";

/**
 * Validates a Stellar address with the SDK (never a hand-written pattern).
 * Accepts G (account), C (contract), M (muxed account) and W (muxed contract)
 * addresses.
 */
export function addressKind(value: string): AddressKind | null {
  const text = value.trim();
  try {
    const type = Address.fromString(text).type;
    if (type === "account" || type === "contract" || type === "muxedAccount" || type === "muxedContract") {
      return type;
    }
    return null;
  } catch {
    return null;
  }
}

export function isValidAddress(value: string): boolean {
  return addressKind(value) !== null;
}

export function isContractId(value: string): boolean {
  return StrKey.isValidContract(value.trim());
}

export function isAccountId(value: string): boolean {
  return StrKey.isValidEd25519PublicKey(value.trim());
}

/** A holder or investor wallet: a G or C address (muxed addresses are not identities). */
export function isWalletAddress(value: string): boolean {
  const kind = addressKind(value);
  return kind === "account" || kind === "contract";
}

export function shortAddress(value: string, chars = 4): string {
  if (value.length <= chars * 2 + 3) return value;
  return `${value.slice(0, chars)}…${value.slice(-chars)}`;
}
