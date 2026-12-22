//! A claim-signing test vector accepted by the real claim issuer contract.
//! The TypeScript signer must reproduce `signature` byte for byte.

extern crate std;

use serde_json::json;
use soroban_sdk::{testutils::Address as _, Address, Bytes};

use crate::{
    fixtures::check_or_write,
    stack::{
        claim_data, claim_message, issuer_signing_key, sign_claim, strkey, to_std_vec, ModuleSet,
        Stack, SCHEME_ED25519, TESTNET_PASSPHRASE, TOPIC_KYC,
    },
};

#[test]
fn claim_signing_vector_is_accepted_by_contract() {
    let s = Stack::deploy(ModuleSet::NONE);
    let wallet = Address::generate(&s.env);
    let identity = s.new_identity(&wallet);
    let created_at = 1_800_000_000u64;
    let valid_until = created_at + 90 * 86_400;
    let key = issuer_signing_key("issuer");

    let (sig, data) =
        sign_claim(&s.env, &key, &s.issuer.address, &identity, TOPIC_KYC, created_at, valid_until);

    // The contract accepts it.
    s.issuer.is_claim_valid(&identity, &TOPIC_KYC, &SCHEME_ED25519, &sig, &data);
    // And a tampered signature is refused.
    let mut bad = to_std_vec(&sig);
    bad[40] ^= 0xff;
    assert!(s
        .issuer
        .try_is_claim_valid(
            &identity,
            &TOPIC_KYC,
            &SCHEME_ED25519,
            &Bytes::from_slice(&s.env, &bad),
            &data
        )
        .is_err());

    let msg = claim_message(
        &s.env,
        &s.issuer.address,
        &identity,
        TOPIC_KYC,
        0,
        &claim_data(created_at, valid_until),
    );
    check_or_write(
        "claim-signing-vector.json",
        &json!({
            "networkPassphrase": TESTNET_PASSPHRASE,
            "seed": hex::encode(key.to_bytes()),
            "publicKey": hex::encode(key.verifying_key().to_bytes()),
            "claimIssuer": strkey(&s.issuer.address),
            "identity": strkey(&identity),
            "topic": TOPIC_KYC,
            "nonce": 0,
            "createdAt": created_at,
            "validUntil": valid_until,
            "message": hex::encode(msg),
            "data": hex::encode(to_std_vec(&data)),
            "signature": hex::encode(to_std_vec(&sig)),
        }),
    );
}
