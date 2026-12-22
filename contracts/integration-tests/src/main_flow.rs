//! The main IssuerDesk user flow, end to end, against the complete stack:
//! deploy, onboard two investors, mint, a refused transfer, fix the cause,
//! a successful transfer, freeze, and wallet recovery.

extern crate std;

use soroban_sdk::{testutils::Address as _, Address, MuxedAddress};

use crate::{
    reader::error_code,
    stack::{country_profile, ModuleSet, Stack, COUNTRY_DE, LOCKUP_LEDGERS, UNIT},
};

const YEAR: u64 = 365 * 86_400;

#[test]
fn main_flow_on_complete_stack() {
    let s = Stack::deploy(ModuleSet::ALL);
    let token = &s.token.address;

    // Wiring is what discovery expects.
    assert_eq!(s.token.compliance(), s.compliance.address);
    assert_eq!(s.token.identity_verifier(), s.verifier.address);
    assert_eq!(s.verifier.identity_registry_storage(), s.irs.address);
    assert_eq!(s.verifier.claim_topics_and_issuers(), s.cti.address);
    assert!(s.irs.linked_tokens().contains(token));
    assert!(s.compliance.linked_tokens().contains(token));

    // Onboard two investors: Alice in the US, Bob in Germany.
    let (alice, _) = s.onboard(&s.us(), YEAR);
    let (bob, _) = s.onboard(&[country_profile(&s.env, COUNTRY_DE)], YEAR);
    s.modules.transfer_allow.allow_user(token, &alice, &s.admin);

    // Mint to Alice, then wait out the lock-up.
    s.token.mint(&alice, &(200 * UNIT), &s.admin);
    assert_eq!(s.token.balance(&alice), 200 * UNIT);
    s.advance_ledgers(LOCKUP_LEDGERS + 1);

    // Refused: Germany is not on the country allowlist.
    let refused = s.token.try_transfer(&alice, MuxedAddress::from(bob.clone()), &(50 * UNIT));
    match refused {
        Err(Ok(err)) => assert_eq!(error_code(&err), 386),
        other => panic!("expected CountryNotAllowed, got {other:?}"),
    }

    // Fix the cause and retry.
    s.modules.country_allow.add_allowed_country(token, &COUNTRY_DE, &s.admin);
    s.token.transfer(&alice, MuxedAddress::from(bob.clone()), &(50 * UNIT));
    assert_eq!(s.token.balance(&bob), 50 * UNIT);

    // Freeze Bob: further transfers to him are refused.
    s.token.set_address_frozen(&bob, &true, &s.admin);
    assert!(s.token.is_frozen(&bob));
    let frozen = s.token.try_transfer(&alice, MuxedAddress::from(bob.clone()), &UNIT);
    match frozen {
        Err(Ok(err)) => assert_eq!(error_code(&err), 302),
        other => panic!("expected AddressFrozen, got {other:?}"),
    }

    // Bob loses his wallet: recover to a new one. The freeze follows him.
    let bob_new = Address::generate(&s.env);
    s.irs.recover_identity(&bob, &bob_new, &s.admin);
    assert!(s.token.recover_balance(&bob, &bob_new, &s.admin));
    assert_eq!(s.token.balance(&bob), 0);
    assert_eq!(s.token.balance(&bob_new), 50 * UNIT);
    assert!(s.token.is_frozen(&bob_new));
    assert_eq!(s.token.total_supply(), 200 * UNIT);
}
