//! Reads the state behind every transfer rule, exactly as the IssuerDesk SDK
//! reader does over RPC, and renders it as the SDK's `TransferState` JSON.
//!
//! Only the standard interfaces are used (trait clients from
//! `stellar-tokens`), so the readings do not depend on the example contracts'
//! concrete types.

extern crate std;

use serde_json::{json, Value};
use soroban_sdk::{Address, Bytes, Env, FromVal};
use stellar_tokens::rwa::{
    claim_topics_and_issuers::ClaimTopicsAndIssuersClient,
    compliance::{
        modules::{
            country_allow::CountryAllowClient,
            country_restrict::CountryRestrictClient,
            initial_lockup_period::InitialLockupPeriodClient,
            max_balance::MaxBalanceClient,
            storage::{country_code, ComplianceModuleStorageKey},
            supply_limit::SupplyLimitClient,
            time_transfers_limits::TimeTransfersLimitsClient,
            transfer_allow::TransferAllowClient,
            ComplianceModuleClient,
        },
        ComplianceClient, ComplianceHook,
    },
    identity_claims::IdentityClaimsClient,
    identity_registry_storage::{
        CountryData, CountryDataManagerClient, IdentityRegistryStorageClient,
    },
};

use crate::stack::{strkey, to_std_vec, Stack};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Operation {
    Transfer,
    Mint,
}

pub fn error_code(err: &soroban_sdk::Error) -> u32 {
    err.get_code()
}

fn hex(bytes: &Bytes) -> std::string::String {
    hex::encode(to_std_vec(bytes))
}

pub fn read_state(
    stack: &Stack,
    op: Operation,
    from: Option<&Address>,
    to: &Address,
    amount: i128,
) -> Value {
    let e = &stack.env;
    let token = &stack.token.address;
    let cti = ClaimTopicsAndIssuersClient::new(e, &stack.verifier.claim_topics_and_issuers());
    let irs_addr = stack.verifier.identity_registry_storage();

    let topics_map = cti.get_claim_topics_and_issuers();
    let mut required = std::vec::Vec::new();
    let mut topic_ids = std::vec::Vec::new();
    for (topic, issuers) in topics_map.iter() {
        topic_ids.push(topic);
        let list: std::vec::Vec<Value> = issuers.iter().map(|a| json!(strkey(&a))).collect();
        required.push(json!({ "topic": topic, "issuers": list }));
    }

    let to_party = read_party(e, stack, &irs_addr, &cti.address, to, &topic_ids);
    let from_party = from.map(|f| read_party(e, stack, &irs_addr, &cti.address, f, &topic_ids));

    let hook = match op {
        Operation::Transfer => ComplianceHook::Transferred,
        Operation::Mint => ComplianceHook::Created,
    };
    let compliance = ComplianceClient::new(e, &stack.token.compliance());
    let mut modules = std::vec::Vec::new();
    for module in compliance.get_modules_for_hook(&hook).iter() {
        modules.push(read_module(e, stack, &module, from, to, &to_party, from_party.as_ref()));
    }

    json!({
        "operation": match op { Operation::Transfer => "transfer", Operation::Mint => "mint" },
        "token": strkey(token),
        "amount": amount.to_string(),
        "ledger": { "sequence": e.ledger().sequence(), "timestamp": e.ledger().timestamp() },
        "paused": stack.token.paused(),
        "from": from_party,
        "to": to_party,
        "requiredTopics": required,
        "modules": modules,
    })
}

fn read_party(
    e: &Env,
    stack: &Stack,
    irs_addr: &Address,
    cti_addr: &Address,
    account: &Address,
    topics: &[u32],
) -> Value {
    let irs = IdentityRegistryStorageClient::new(e, irs_addr);
    let countries_client = CountryDataManagerClient::new(e, irs_addr);
    let identity = match irs.try_stored_identity(account) {
        Ok(Ok(id)) => Some(id),
        _ => None,
    };
    let countries: std::vec::Vec<u32> = countries_client
        .get_country_data_entries(account)
        .iter()
        .map(|v| country_code(&CountryData::from_val(e, &v).country))
        .collect();

    let mut claims = std::vec::Vec::new();
    if let Some(id) = &identity {
        let identity_client = IdentityClaimsClient::new(e, id);
        for topic in topics {
            for claim_id in identity_client.get_claim_ids_by_topic(topic).iter() {
                let claim = identity_client.get_claim(&claim_id);
                let issuer = rwa_claim_issuer_example::contract::ClaimIssuerContractClient::new(
                    e,
                    &claim.issuer,
                );
                let validation = match issuer.try_is_claim_valid(
                    id,
                    &claim.topic,
                    &claim.scheme,
                    &claim.signature,
                    &claim.data,
                ) {
                    Ok(Ok(())) => json!({ "ok": true }),
                    Err(Ok(err)) => json!({ "ok": false, "code": error_code(&err) }),
                    _ => json!({ "ok": false, "code": null }),
                };
                let data = to_std_vec(&claim.data);
                let valid_until = if data.len() >= 16 {
                    Some(u64::from_be_bytes(data[8..16].try_into().unwrap()))
                } else {
                    None
                };
                let sig = to_std_vec(&claim.signature);
                let key_allowed = if sig.len() >= 32 {
                    match issuer.try_is_key_allowed(
                        &Bytes::from_slice(e, &sig[..32]),
                        cti_addr,
                        &claim.topic,
                    ) {
                        Ok(Ok(v)) => Some(v),
                        _ => None,
                    }
                } else {
                    None
                };
                claims.push(json!({
                    "topic": claim.topic,
                    "issuer": strkey(&claim.issuer),
                    "scheme": claim.scheme,
                    "data": hex(&claim.data),
                    "validUntil": valid_until,
                    "keyAllowed": key_allowed,
                    "validation": validation,
                }));
            }
        }
    }

    json!({
        "address": strkey(account),
        "balance": stack.token.balance(account).to_string(),
        "frozenTokens": stack.token.get_frozen_tokens(account).to_string(),
        "addressFrozen": stack.token.is_frozen(account),
        "identity": identity.as_ref().map(strkey),
        "countries": countries,
        "claims": claims,
    })
}

fn identity_of(stack: &Stack, account: &Address) -> Option<Address> {
    match stack.irs.try_stored_identity(account) {
        Ok(Ok(id)) => Some(id),
        _ => None,
    }
}

fn read_module(
    e: &Env,
    stack: &Stack,
    module: &Address,
    from: Option<&Address>,
    to: &Address,
    to_party: &Value,
    _from_party: Option<&Value>,
) -> Value {
    let token = &stack.token.address;
    let base = ComplianceModuleClient::new(e, module);
    let name = match base.try_name() {
        Ok(Ok(n)) => {
            let mut buf = std::vec![0u8; n.len() as usize];
            n.copy_into_slice(&mut buf);
            std::string::String::from_utf8(buf).unwrap()
        }
        _ => std::string::String::new(),
    };
    let compliance_bound = match base.try_get_compliance_address(token) {
        Ok(Ok(addr)) => addr == stack.compliance.address,
        _ => false,
    };
    let irs_set = e.as_contract(module, || {
        e.storage().persistent().has(&ComplianceModuleStorageKey::Registry(token.clone()))
    });

    let kind = match name.as_str() {
        "CountryAllowModule" => "country_allow",
        "CountryRestrictModule" => "country_restrict",
        "TransferAllowModule" => "transfer_allow",
        "InitialLockupPeriodModule" => "initial_lockup_period",
        "MaxBalanceModule" => "max_balance",
        "SupplyLimitModule" => "supply_limit",
        "TimeTransfersLimitsModule" => "time_transfers_limits",
        _ => "unknown",
    };

    let countries: std::vec::Vec<u32> = to_party["countries"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_u64().unwrap() as u32)
        .collect();

    let details = match kind {
        "country_allow" => {
            let c = CountryAllowClient::new(e, module);
            let list: std::vec::Vec<Value> = countries
                .iter()
                .map(|code| json!({ "country": code, "listed": c.is_country_allowed(token, code) }))
                .collect();
            json!({ "countries": list })
        }
        "country_restrict" => {
            let c = CountryRestrictClient::new(e, module);
            let list: std::vec::Vec<Value> = countries
                .iter()
                .map(|code| {
                    json!({ "country": code, "listed": c.is_country_restricted(token, code) })
                })
                .collect();
            json!({ "countries": list })
        }
        "transfer_allow" => {
            let c = TransferAllowClient::new(e, module);
            json!({
                "fromAllowed": from.map(|f| c.is_user_allowed(token, f)),
                "toAllowed": c.is_user_allowed(token, to),
            })
        }
        "initial_lockup_period" => {
            let c = InitialLockupPeriodClient::new(e, module);
            let locks_of = |wallet: &Address| {
                let d = c.get_locked_details(token, wallet);
                let locks: std::vec::Vec<Value> = d
                    .locks
                    .iter()
                    .map(|l| {
                        json!({ "amount": l.amount.to_string(), "releaseLedger": l.release_ledger })
                    })
                    .collect();
                json!({ "totalLocked": d.total_locked.to_string(), "locks": locks })
            };
            json!({
                "period": c.get_lockup_period(token),
                "fromLocks": from.map(locks_of),
                "toLocks": locks_of(to),
            })
        }
        "max_balance" => {
            let c = MaxBalanceClient::new(e, module);
            let bal = |acct: &Address| {
                identity_of(stack, acct).map(|id| c.get_id_balance(token, &id).to_string())
            };
            json!({
                "max": c.get_max_balance(token).to_string(),
                "fromIdentityBalance": from.and_then(bal),
                "toIdentityBalance": bal(to),
                "presetCompleted": c.is_preset_completed(token),
            })
        }
        "supply_limit" => {
            let c = SupplyLimitClient::new(e, module);
            json!({
                "limit": c.get_supply_limit(token).to_string(),
                "count": c.get_supply_count(token).to_string(),
            })
        }
        "time_transfers_limits" => {
            let c = TimeTransfersLimitsClient::new(e, module);
            let limits = c.get_time_transfer_limits(token);
            let from_id = from.and_then(|f| identity_of(stack, f));
            let list: std::vec::Vec<Value> = limits
                .iter()
                .map(|l| {
                    let counter = from_id
                        .as_ref()
                        .map(|id| c.get_transfer_counter(token, id, &l.limit_duration));
                    json!({
                        "duration": l.limit_duration,
                        "value": l.limit_value.to_string(),
                        "counter": counter.map(|ct| json!({
                            "value": ct.value.to_string(),
                            "deadline": ct.deadline,
                        })),
                    })
                })
                .collect();
            json!({ "limits": list })
        }
        _ => json!({}),
    };

    json!({
        "address": strkey(module),
        "name": name,
        "kind": kind,
        "codeVerified": null,
        "complianceBound": compliance_bound,
        "irsSet": irs_set,
        "details": details,
    })
}
