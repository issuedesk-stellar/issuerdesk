//! One scenario per refusal reason. Each case records what the transfer
//! checker reads and what the real contract call returned.

extern crate std;

use serde_json::{json, Value};
use soroban_sdk::{
    contract, contractimpl, testutils::Address as _, Address, Bytes, Env, MuxedAddress, String,
};
use stellar_tokens::rwa::compliance::{AccountSnapshot, ComplianceHook, TransferKind};

use crate::{
    fixtures::check_or_write,
    reader::{error_code, read_state, Operation},
    stack::{
        citizenship_profile, country_profile, issuer_signing_key, ModuleSet, Stack, COUNTRY_DE,
        COUNTRY_KP, COUNTRY_US, LOCKUP_LEDGERS, TOPIC_KYC, UNIT,
    },
};

const YEAR: u64 = 365 * 86_400;

/// A compliance module the checker does not know. It allows everything.
#[contract]
pub struct MysteryModule;

#[contractimpl]
impl MysteryModule {
    pub fn on_transfer(
        _e: Env,
        _from: AccountSnapshot,
        _to: AccountSnapshot,
        _amount: i128,
        _kind: TransferKind,
        _token: Address,
    ) {
    }

    pub fn on_created(_e: Env, _to: AccountSnapshot, _amount: i128, _token: Address) {}

    pub fn on_destroyed(_e: Env, _from: AccountSnapshot, _amount: i128, _token: Address) {}

    pub fn name(e: Env) -> String {
        String::from_str(&e, "MysteryModule")
    }
}

struct Base<'a> {
    stack: Stack<'a>,
    alice: Address,
    bob: Address,
}

/// Alice (200 tokens, allowlisted) and Bob (100 tokens), both verified in the
/// US, with the mint locks already expired.
fn base<'a>(set: ModuleSet) -> Base<'a> {
    let stack = Stack::deploy(set);
    let (alice, _) = stack.onboard(&stack.us(), YEAR);
    let (bob, _) = stack.onboard(&stack.us(), YEAR);
    if set.transfer_allow {
        stack.modules.transfer_allow.allow_user(&stack.token.address, &alice, &stack.admin);
    }
    stack.token.mint(&alice, &(200 * UNIT), &stack.admin);
    stack.token.mint(&bob, &(100 * UNIT), &stack.admin);
    stack.advance_ledgers(LOCKUP_LEDGERS + 1);
    Base { stack, alice, bob }
}

fn outcome_transfer(stack: &Stack, from: &Address, to: &Address, amount: i128) -> Value {
    match stack.token.try_transfer(from, MuxedAddress::from(to.clone()), &amount) {
        Ok(_) => json!({ "ok": true }),
        Err(Ok(err)) => json!({ "ok": false, "code": error_code(&err) }),
        Err(Err(_)) => json!({ "ok": false, "code": null }),
    }
}

fn outcome_mint(stack: &Stack, to: &Address, amount: i128) -> Value {
    match stack.token.try_mint(to, &amount, &stack.admin) {
        Ok(_) => json!({ "ok": true }),
        Err(Ok(err)) => json!({ "ok": false, "code": error_code(&err) }),
        Err(Err(_)) => json!({ "ok": false, "code": null }),
    }
}

fn transfer_case(name: &str, stack: &Stack, from: &Address, to: &Address, amount: i128) -> Value {
    let state = read_state(stack, Operation::Transfer, Some(from), to, amount);
    let expected = outcome_transfer(stack, from, to, amount);
    json!({ "name": name, "state": state, "expected": expected })
}

fn mint_case(name: &str, stack: &Stack, to: &Address, amount: i128) -> Value {
    let state = read_state(stack, Operation::Mint, None, to, amount);
    let expected = outcome_mint(stack, to, amount);
    json!({ "name": name, "state": state, "expected": expected })
}

fn build_cases() -> std::vec::Vec<Value> {
    let mut cases = std::vec::Vec::new();

    {
        let b = base(ModuleSet::ALL);
        cases.push(transfer_case(
            "transfer passes every rule",
            &b.stack,
            &b.alice,
            &b.bob,
            50 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::ALL);
        b.stack.token.pause(&b.stack.admin);
        cases.push(transfer_case("token is paused", &b.stack, &b.alice, &b.bob, 50 * UNIT));
    }
    {
        let b = base(ModuleSet::ALL);
        b.stack.token.set_address_frozen(&b.alice, &true, &b.stack.admin);
        cases.push(transfer_case("sender wallet is frozen", &b.stack, &b.alice, &b.bob, 50 * UNIT));
    }
    {
        let b = base(ModuleSet::ALL);
        b.stack.token.set_address_frozen(&b.bob, &true, &b.stack.admin);
        cases.push(transfer_case(
            "recipient wallet is frozen",
            &b.stack,
            &b.alice,
            &b.bob,
            50 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::ALL);
        b.stack.token.freeze_partial_tokens(&b.alice, &(180 * UNIT), &b.stack.admin);
        cases.push(transfer_case(
            "part of the sender balance is frozen",
            &b.stack,
            &b.alice,
            &b.bob,
            50 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::ALL);
        cases.push(transfer_case("amount above balance", &b.stack, &b.alice, &b.bob, 300 * UNIT));
    }
    {
        let b = base(ModuleSet::ALL);
        let dave = Address::generate(&b.stack.env);
        cases.push(transfer_case(
            "recipient has no identity",
            &b.stack,
            &b.alice,
            &dave,
            10 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::ALL);
        let (carol, _) = b.stack.onboard(&b.stack.us(), 1_000);
        b.stack.advance_ledgers(300);
        cases.push(transfer_case(
            "recipient proof has expired",
            &b.stack,
            &b.alice,
            &carol,
            10 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        let other_issuer =
            s.env.register(rwa_claim_issuer_example::contract::ClaimIssuerContract, (&s.admin,));
        let other_key = issuer_signing_key("untrusted issuer");
        // The other issuer is trusted only by a registry of its own.
        let other_cti = rwa_claim_topics_and_issuers_example::contract::ClaimTopicsAndIssuersContractClient::new(
            &s.env,
            &s.env.register(
                rwa_claim_topics_and_issuers_example::contract::ClaimTopicsAndIssuersContract,
                (&s.admin, &s.admin),
            ),
        );
        other_cti.add_claim_topic(&TOPIC_KYC, &s.admin);
        other_cti.add_trusted_issuer(
            &other_issuer,
            &soroban_sdk::vec![&s.env, TOPIC_KYC],
            &s.admin,
        );
        rwa_claim_issuer_example::contract::ClaimIssuerContractClient::new(&s.env, &other_issuer)
            .allow_key(
                &Bytes::from_slice(&s.env, &other_key.verifying_key().to_bytes()),
                &other_cti.address,
                &TOPIC_KYC,
            );
        let erin = Address::generate(&s.env);
        let erin_id = s.new_identity(&erin);
        s.add_kyc_claim(&erin_id, &other_issuer, &other_key, YEAR);
        s.register_identity(&erin, &erin_id, &s.us());
        cases.push(transfer_case(
            "recipient proof is from an untrusted issuer",
            s,
            &b.alice,
            &erin,
            10 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        s.issuer.remove_key(
            &Bytes::from_slice(&s.env, &s.issuer_key.verifying_key().to_bytes()),
            &s.cti.address,
            &TOPIC_KYC,
        );
        cases.push(transfer_case("issuer signing key was removed", s, &b.alice, &b.bob, 10 * UNIT));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        let (carol, _) = s.onboard(&[country_profile(&s.env, COUNTRY_DE)], YEAR);
        cases.push(transfer_case(
            "recipient country is not allowed",
            s,
            &b.alice,
            &carol,
            10 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        let (frank, _) = s.onboard(
            &[country_profile(&s.env, COUNTRY_US), citizenship_profile(&s.env, COUNTRY_KP)],
            YEAR,
        );
        cases.push(transfer_case(
            "recipient country is restricted",
            s,
            &b.alice,
            &frank,
            10 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        let (carol, _) = s.onboard(&s.us(), YEAR);
        cases.push(transfer_case(
            "neither party is on the transfer allowlist",
            s,
            &b.bob,
            &carol,
            10 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        s.token.mint(&b.alice, &(100 * UNIT), &s.admin);
        cases.push(transfer_case(
            "tokens are still in the lock-up period",
            s,
            &b.alice,
            &b.bob,
            250 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        s.token.mint(&b.bob, &(380 * UNIT), &s.admin);
        cases.push(transfer_case(
            "recipient would exceed the balance limit",
            s,
            &b.alice,
            &b.bob,
            50 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        s.token.transfer(&b.alice, MuxedAddress::from(b.bob.clone()), &(60 * UNIT));
        cases.push(transfer_case(
            "sender would exceed the time-window limit",
            s,
            &b.alice,
            &b.bob,
            60 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::NONE);
        let s = &b.stack;
        let token = &s.token.address;
        let m = &s.modules.max_balance;
        m.set_identity_registry_storage(token, &s.irs.address, &s.admin);
        m.set_max_balance(token, &(1_000 * UNIT), &s.admin);
        s.register(&m.address, &[ComplianceHook::Transferred]);
        cases.push(transfer_case(
            "module is not bound to the compliance contract",
            s,
            &b.alice,
            &b.bob,
            10 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::NONE);
        let s = &b.stack;
        let token = &s.token.address;
        let m = &s.modules.max_balance;
        m.set_compliance_address(token, &s.compliance.address, &s.admin);
        m.set_identity_registry_storage(token, &s.irs.address, &s.admin);
        m.set_max_balance(token, &(1_000 * UNIT), &s.admin);
        s.register(&m.address, &[ComplianceHook::Transferred]);
        cases.push(transfer_case(
            "balance-limit module was added without loading existing balances",
            s,
            &b.alice,
            &b.bob,
            10 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::NONE);
        let s = &b.stack;
        let mystery = s.env.register(MysteryModule, ());
        s.register(&mystery, &[ComplianceHook::Transferred]);
        cases.push(transfer_case(
            "an unknown module is registered",
            s,
            &b.alice,
            &b.bob,
            10 * UNIT,
        ));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        let (carol, _) = s.onboard(&s.us(), YEAR);
        cases.push(mint_case("mint passes every rule", s, &carol, 10 * UNIT));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        s.modules.supply_limit.set_supply_limit(&s.token.address, &(350 * UNIT), &s.admin);
        let (carol, _) = s.onboard(&s.us(), YEAR);
        cases.push(mint_case("mint would exceed the supply limit", s, &carol, 100 * UNIT));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        cases.push(mint_case("mint would exceed the balance limit", s, &b.bob, 450 * UNIT));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        let dave = Address::generate(&s.env);
        cases.push(mint_case("mint to a wallet with no identity", s, &dave, 10 * UNIT));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        s.token.pause(&s.admin);
        cases.push(mint_case("mint while the token is paused", s, &b.bob, 10 * UNIT));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        s.token.set_address_frozen(&b.bob, &true, &s.admin);
        cases.push(mint_case("mint to a frozen wallet", s, &b.bob, 10 * UNIT));
    }
    {
        let b = base(ModuleSet::ALL);
        let s = &b.stack;
        let (carol, _) = s.onboard(&[country_profile(&s.env, COUNTRY_DE)], YEAR);
        cases.push(mint_case(
            "mint to a recipient whose country is not allowed",
            s,
            &carol,
            10 * UNIT,
        ));
    }

    cases
}

#[test]
fn checker_case_table_matches_contracts() {
    let cases = build_cases();

    // Sanity: the table covers every refusal reason the checker explains.
    let codes: std::vec::Vec<Option<u64>> =
        cases.iter().map(|c| c["expected"]["code"].as_u64()).collect();
    for code in [1000, 302, 303, 304, 321, 383, 386, 387, 388, 392, 393, 394, 398, 399] {
        assert!(codes.contains(&Some(code)), "no case produced error {code}");
    }
    assert!(codes.contains(&None), "no passing case");

    check_or_write(
        "checker-cases.json",
        &json!({
            "generatedBy": "contracts/integration-tests (cargo test)",
            "upstream": "OpenZeppelin/stellar-contracts v0.8.0",
            "cases": cases,
        }),
    );
}
