/**
 * Plain-language meanings for the contract error codes of OpenZeppelin
 * stellar-contracts v0.8.0 (RWA token, identity stack, compliance, modules,
 * pausable, access control, ownable, fungible base).
 */
export interface ErrorInfo {
  code: number;
  name: string;
  meaning: string;
}

const TABLE: [number, string, string][] = [
  [100, "InsufficientBalance", "The account does not have enough tokens."],
  [101, "InsufficientAllowance", "The spender's allowance is too small."],
  [103, "LessThanZero", "Amounts must not be negative."],
  [104, "MathOverflow", "An amount overflowed."],
  [105, "UnsetMetadata", "Token metadata is not set."],
  [300, "InsufficientBalance", "The account does not have enough tokens."],
  [301, "LessThanZero", "Amounts must not be negative."],
  [302, "AddressFrozen", "A wallet in this operation is frozen."],
  [303, "InsufficientFreeTokens", "The sender does not have enough unfrozen tokens."],
  [304, "IdentityVerificationFailed", "A wallet does not hold a valid proof for every required topic."],
  [307, "ComplianceNotSet", "The token has no compliance contract."],
  [308, "OnchainIdNotSet", "The token's on-chain ID is not set."],
  [309, "VersionNotSet", "The token version is not set."],
  [310, "ClaimTopicsAndIssuersNotSet", "The verifier has no claim topics and issuers contract."],
  [311, "IdentityRegistryStorageNotSet", "The verifier has no identity registry."],
  [312, "IdentityVerifierNotSet", "The token has no identity verifier."],
  [313, "IdentityMismatch", "The new wallet is not the recovery target of the old wallet."],
  [314, "BatchSizeMismatch", "Batch lists have different lengths."],
  [320, "IdentityOverwrite", "This wallet already has an identity in the registry."],
  [321, "IdentityNotFound", "This wallet is not registered in the identity registry."],
  [322, "CountryDataNotFound", "No country entry exists at that position."],
  [323, "EmptyCountryList", "At least one country entry is required."],
  [324, "MaxCountryEntriesReached", "This wallet has the maximum number of country entries."],
  [325, "AccountRecovered", "This wallet was recovered to a new wallet."],
  [326, "MetadataTooManyEntries", "Too many metadata entries."],
  [327, "MetadataStringTooLong", "A metadata value is too long."],
  [328, "AccountHasBalance", "The wallet still holds tokens."],
  [329, "BatchSizeMismatch", "Batch lists have different lengths."],
  [330, "TokenNotFound", "The token is not bound to this contract."],
  [331, "TokenAlreadyBound", "The token is already bound to this contract."],
  [332, "MaxTokensReached", "This contract serves the maximum number of tokens."],
  [334, "BindBatchDuplicates", "The token list contains duplicates."],
  [340, "ClaimNotFound", "The identity holds no such proof."],
  [341, "ClaimNotValid", "The proof is not valid."],
  [350, "SigDataMismatch", "The proof uses a signature scheme this issuer does not accept."],
  [351, "KeyIsEmpty", "The signing key is empty."],
  [352, "KeyAlreadyAllowed", "This signing key is already allowed."],
  [353, "KeyNotFound", "This signing key is not registered."],
  [354, "NotAllowed", "The proof is expired, revoked, or signed by a key that is not allowed."],
  [355, "LimitExceeded", "Too many signing keys."],
  [356, "NoKeysForTopic", "The issuer has no signing key for this topic."],
  [357, "InvalidClaimDataExpiration", "The proof's validity dates are malformed."],
  [360, "ModuleAlreadyRegistered", "The rule module is already registered on this hook."],
  [361, "ModuleNotRegistered", "The rule module is not registered on this hook."],
  [362, "ModuleBoundExceeded", "Too many rule modules on this hook."],
  [363, "TokenNotBound", "The token is not bound to the compliance contract."],
  [370, "ClaimTopicDoesNotExist", "This proof topic is not required."],
  [371, "IssuerDoesNotExist", "This issuer is not trusted."],
  [372, "ClaimTopicAlreadyExists", "This proof topic is already required."],
  [373, "IssuerAlreadyExists", "This issuer is already trusted."],
  [374, "MaxClaimTopicsLimitReached", "Too many required proof topics."],
  [375, "MaxIssuersLimitReached", "Too many trusted issuers."],
  [376, "ClaimTopicsSetCannotBeEmpty", "A trusted issuer needs at least one topic."],
  [383, "TransferLimitExceeded", "The sender would exceed a time-window transfer limit."],
  [384, "LimitBoundExceeded", "Too many time-window limits."],
  [385, "LimitNotFound", "No time-window limit with that duration."],
  [386, "CountryNotAllowed", "The recipient has no country on the allow list."],
  [387, "CountryRestricted", "The recipient has a restricted country."],
  [388, "UserNotAllowed", "Neither the sender nor the recipient is on the transfer allowlist."],
  [389, "LockBoundExceeded", "The recipient has too many lock-up entries."],
  [390, "InvalidAmount", "The amount is not valid."],
  [391, "MathOverflow", "An amount overflowed in a rule module."],
  [392, "MathUnderflow", "A rule module's books would go negative (existing balances were not loaded)."],
  [393, "MaxBalanceExceeded", "The recipient would exceed the maximum balance."],
  [394, "SupplyLimitExceeded", "The mint would exceed the supply limit."],
  [395, "PresetAlreadyCompleted", "Preset loading is already marked complete."],
  [396, "IdentityRegistryNotSet", "The rule module has no identity registry for this token."],
  [397, "BatchSizeMismatch", "Batch lists have different lengths."],
  [398, "ComplianceNotSet", "The rule module is not bound to the compliance contract for this token."],
  [399, "InsufficientUnlockedBalance", "The sender's tokens are still in the lock-up period."],
  [1000, "EnforcedPause", "The token is paused."],
  [1001, "ExpectedPause", "The token is not paused."],
  [2000, "Unauthorized", "The signer does not hold the role this action needs."],
  [2001, "AdminNotSet", "The contract has no admin."],
  [2005, "RoleNotFound", "The role does not exist."],
  [2007, "RoleNotHeld", "The account does not hold this role."],
  [2100, "OwnerNotSet", "The contract has no owner."],
];

const BY_CODE = new Map<number, ErrorInfo>(TABLE.map(([code, name, meaning]) => [code, { code, name, meaning }]));

export function errorInfo(code: number): ErrorInfo {
  return BY_CODE.get(code) ?? { code, name: `Error ${code}`, meaning: `The contract returned error ${code}.` };
}

/** Extracts the contract error code from a simulation or host error message. */
export function parseContractErrorCode(message: string): number | null {
  const match = /Error\(Contract, #(\d+)\)/.exec(message);
  return match ? Number(match[1]) : null;
}

/** An error raised by a contract call, with its code when there is one. */
export class ContractCallError extends Error {
  readonly code: number | null;
  readonly raw: string;
  constructor(raw: string, context?: string) {
    const code = parseContractErrorCode(raw);
    const info = code === null ? null : errorInfo(code);
    const authFailure = /Error\(Auth,/.test(raw);
    const summary = info
      ? `${info.meaning} (${info.name}, ${info.code})`
      : authFailure
        ? "The transaction is missing a required signature or authorization."
        : firstLine(raw);
    super(context ? `${context}: ${summary}` : summary);
    this.name = "ContractCallError";
    this.code = code;
    this.raw = raw;
  }
}

function firstLine(text: string): string {
  const line = text.split("\n").find((l) => l.trim().length > 0) ?? text;
  return line.length > 300 ? `${line.slice(0, 300)}…` : line;
}
