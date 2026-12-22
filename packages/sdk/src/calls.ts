import { Contract, type xdr } from "@stellar/stellar-sdk";

import { MANAGER_ROLE } from "./kinds.js";
import { countryDataScVal, sc, transferLimitScVal, type ComplianceHook, type CountryRelation } from "./scval.js";

/** A contract call, before it becomes an operation. */
export interface Call {
  contract: string;
  method: string;
  args: xdr.ScVal[];
}

export function toOperation(call: Call): xdr.Operation {
  return new Contract(call.contract).call(call.method, ...call.args);
}

const call = (contract: string, method: string, ...args: xdr.ScVal[]): Call => ({ contract, method, args });

/** Token (RWATokenContract). Operator functions need the `manager` role. */
export const tokenCalls = {
  transfer: (token: string, from: string, to: string, amount: bigint) =>
    call(token, "transfer", sc.address(from), sc.address(to), sc.i128(amount)),
  mint: (token: string, to: string, amount: bigint, operator: string) =>
    call(token, "mint", sc.address(to), sc.i128(amount), sc.address(operator)),
  burn: (token: string, user: string, amount: bigint, operator: string) =>
    call(token, "burn", sc.address(user), sc.i128(amount), sc.address(operator)),
  forcedTransfer: (token: string, from: string, to: string, amount: bigint, operator: string) =>
    call(token, "forced_transfer", sc.address(from), sc.address(to), sc.i128(amount), sc.address(operator)),
  setAddressFrozen: (token: string, user: string, freeze: boolean, operator: string) =>
    call(token, "set_address_frozen", sc.address(user), sc.bool(freeze), sc.address(operator)),
  freezePartial: (token: string, user: string, amount: bigint, operator: string) =>
    call(token, "freeze_partial_tokens", sc.address(user), sc.i128(amount), sc.address(operator)),
  unfreezePartial: (token: string, user: string, amount: bigint, operator: string) =>
    call(token, "unfreeze_partial_tokens", sc.address(user), sc.i128(amount), sc.address(operator)),
  recoverBalance: (token: string, oldAccount: string, newAccount: string, operator: string) =>
    call(token, "recover_balance", sc.address(oldAccount), sc.address(newAccount), sc.address(operator)),
  pause: (token: string, caller: string) => call(token, "pause", sc.address(caller)),
  unpause: (token: string, caller: string) => call(token, "unpause", sc.address(caller)),
};

export const ctiCalls = {
  addClaimTopic: (cti: string, topic: number, operator: string) =>
    call(cti, "add_claim_topic", sc.u32(topic), sc.address(operator)),
  removeClaimTopic: (cti: string, topic: number, operator: string) =>
    call(cti, "remove_claim_topic", sc.u32(topic), sc.address(operator)),
  addTrustedIssuer: (cti: string, issuer: string, topics: number[], operator: string) =>
    call(cti, "add_trusted_issuer", sc.address(issuer), sc.u32Vec(topics), sc.address(operator)),
  removeTrustedIssuer: (cti: string, issuer: string, operator: string) =>
    call(cti, "remove_trusted_issuer", sc.address(issuer), sc.address(operator)),
};

export const claimIssuerCalls = {
  allowKey: (issuer: string, publicKey: Uint8Array, registry: string, topic: number) =>
    call(issuer, "allow_key", sc.bytes(publicKey), sc.address(registry), sc.u32(topic)),
  removeKey: (issuer: string, publicKey: Uint8Array, registry: string, topic: number) =>
    call(issuer, "remove_key", sc.bytes(publicKey), sc.address(registry), sc.u32(topic)),
};

export const identityCalls = {
  addClaim: (
    identity: string,
    claim: { topic: number; scheme: number; issuer: string; signature: Uint8Array; data: Uint8Array; uri: string },
  ) =>
    call(
      identity,
      "add_claim",
      sc.u32(claim.topic),
      sc.u32(claim.scheme),
      sc.address(claim.issuer),
      sc.bytes(claim.signature),
      sc.bytes(claim.data),
      sc.string(claim.uri),
    ),
  removeClaim: (identity: string, claimId: Uint8Array) => call(identity, "remove_claim", sc.bytes(claimId)),
};

export const registryCalls = {
  addIdentity: (irs: string, account: string, identity: string, countries: CountryRelation[], operator: string) =>
    call(
      irs,
      "add_identity",
      sc.address(account),
      sc.address(identity),
      sc.vec(countries.map(countryDataScVal)),
      sc.address(operator),
    ),
  removeIdentity: (irs: string, account: string, operator: string) =>
    call(irs, "remove_identity", sc.address(account), sc.address(operator)),
  addCountries: (irs: string, account: string, countries: CountryRelation[], operator: string) =>
    call(irs, "add_country_data_entries", sc.address(account), sc.vec(countries.map(countryDataScVal)), sc.address(operator)),
  modifyCountry: (irs: string, account: string, index: number, country: CountryRelation, operator: string) =>
    call(irs, "modify_country_data", sc.address(account), sc.u32(index), countryDataScVal(country), sc.address(operator)),
  recoverIdentity: (irs: string, oldAccount: string, newAccount: string, operator: string) =>
    call(irs, "recover_identity", sc.address(oldAccount), sc.address(newAccount), sc.address(operator)),
  bindToken: (irs: string, token: string, operator: string) =>
    call(irs, "bind_token", sc.address(token), sc.address(operator)),
};

export const complianceCalls = {
  bindToken: (compliance: string, token: string, operator: string) =>
    call(compliance, "bind_token", sc.address(token), sc.address(operator)),
  addModuleTo: (compliance: string, hook: ComplianceHook, module: string, operator: string) =>
    call(compliance, "add_module_to", sc.unitEnum(hook), sc.address(module), sc.address(operator)),
  removeModuleFrom: (compliance: string, hook: ComplianceHook, module: string, operator: string) =>
    call(compliance, "remove_module_from", sc.unitEnum(hook), sc.address(module), sc.address(operator)),
};

/** Module configuration calls. Every module function takes the token first. */
export const moduleCalls = {
  setComplianceAddress: (module: string, token: string, compliance: string, operator: string) =>
    call(module, "set_compliance_address", sc.address(token), sc.address(compliance), sc.address(operator)),
  setIdentityRegistry: (module: string, token: string, irs: string, operator: string) =>
    call(module, "set_identity_registry_storage", sc.address(token), sc.address(irs), sc.address(operator)),
  addAllowedCountry: (module: string, token: string, country: number, operator: string) =>
    call(module, "add_allowed_country", sc.address(token), sc.u32(country), sc.address(operator)),
  removeAllowedCountry: (module: string, token: string, country: number, operator: string) =>
    call(module, "remove_allowed_country", sc.address(token), sc.u32(country), sc.address(operator)),
  addCountryRestriction: (module: string, token: string, country: number, operator: string) =>
    call(module, "add_country_restriction", sc.address(token), sc.u32(country), sc.address(operator)),
  removeCountryRestriction: (module: string, token: string, country: number, operator: string) =>
    call(module, "remove_country_restriction", sc.address(token), sc.u32(country), sc.address(operator)),
  allowUser: (module: string, token: string, user: string, operator: string) =>
    call(module, "allow_user", sc.address(token), sc.address(user), sc.address(operator)),
  disallowUser: (module: string, token: string, user: string, operator: string) =>
    call(module, "disallow_user", sc.address(token), sc.address(user), sc.address(operator)),
  setLockupPeriod: (module: string, token: string, ledgers: number, operator: string) =>
    call(module, "set_lockup_period", sc.address(token), sc.u32(ledgers), sc.address(operator)),
  setMaxBalance: (module: string, token: string, max: bigint, operator: string) =>
    call(module, "set_max_balance", sc.address(token), sc.i128(max), sc.address(operator)),
  presetIdBalance: (module: string, token: string, identity: string, balance: bigint, operator: string) =>
    call(module, "preset_id_balance", sc.address(token), sc.address(identity), sc.i128(balance), sc.address(operator)),
  setSupplyLimit: (module: string, token: string, limit: bigint, operator: string) =>
    call(module, "set_supply_limit", sc.address(token), sc.i128(limit), sc.address(operator)),
  presetSupplyCount: (module: string, token: string, supply: bigint, operator: string) =>
    call(module, "preset_supply_count", sc.address(token), sc.i128(supply), sc.address(operator)),
  setTimeTransferLimit: (module: string, token: string, limit: { duration: number; value: bigint }, operator: string) =>
    call(module, "set_time_transfer_limit", sc.address(token), transferLimitScVal(limit), sc.address(operator)),
  removeTimeTransferLimit: (module: string, token: string, duration: number, operator: string) =>
    call(module, "remove_time_transfer_limit", sc.address(token), sc.u32(duration), sc.address(operator)),
};

export const roleSymbol = () => sc.symbol(MANAGER_ROLE);
