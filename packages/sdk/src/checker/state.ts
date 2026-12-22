/**
 * The state behind every transfer rule, as read from the chain. The same shape
 * is produced by the Rust integration tests from real contract execution
 * (contracts/integration-tests/src/reader.rs), so the evaluator is tested
 * against what the contracts actually decided.
 *
 * Amounts are decimal strings of base units so the state survives JSON.
 */

export type CheckedOperation = "transfer" | "mint";

export interface ClaimValidation {
  ok: boolean;
  code?: number | null;
}

export interface PartyClaim {
  topic: number;
  issuer: string;
  scheme: number;
  /** Hex of the proof data (created_at || valid_until for the Ed25519 issuer). */
  data: string;
  /** Ledger timestamp (seconds) after which the proof is expired; null when unreadable. */
  validUntil: number | null;
  /** Whether the signing key is still allowed by the issuer for this topic; null when unknown. */
  keyAllowed: boolean | null;
  /** What the claim issuer's `is_claim_valid` answered at the read ledger. */
  validation: ClaimValidation;
}

export interface PartyState {
  address: string;
  balance: string;
  frozenTokens: string;
  addressFrozen: boolean;
  /** Identity contract registered for the wallet; null when unregistered. */
  identity: string | null;
  countries: number[];
  claims: PartyClaim[];
}

export interface CountryListing {
  country: number;
  listed: boolean;
}

export interface LockState {
  totalLocked: string;
  locks: { amount: string; releaseLedger: number }[];
}

export type ModuleDetails =
  | { countries: CountryListing[] }
  | { fromAllowed: boolean | null; toAllowed: boolean }
  | { period: number; fromLocks: LockState | null; toLocks: LockState }
  | { max: string; fromIdentityBalance: string | null; toIdentityBalance: string | null; presetCompleted: boolean }
  | { limit: string; count: string }
  | { limits: { duration: number; value: string; counter: { value: string; deadline: number } | null }[] }
  | Record<string, never>;

export interface ModuleState {
  address: string;
  name: string;
  /** Module kind, or "unknown" for modules IssuerDesk does not know. */
  kind: string;
  /** True when the code hash matches the IssuerDesk build; null when not checked. */
  codeVerified: boolean | null;
  /** Whether the module's compliance address for this token is the token's compliance contract. */
  complianceBound: boolean;
  /** Whether the module has an identity registry for this token. */
  irsSet: boolean;
  details: ModuleDetails;
}

export interface TransferState {
  operation: CheckedOperation;
  token: string;
  amount: string;
  ledger: { sequence: number; timestamp: number };
  paused: boolean;
  /** The sender; null for a mint. */
  from: PartyState | null;
  to: PartyState;
  requiredTopics: { topic: number; issuers: string[] }[];
  /** Modules registered on the operation's hook, in the order the compliance contract runs them. */
  modules: ModuleState[];
}
