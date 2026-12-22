//! Deploys and wires the complete RWA stack in the Soroban test environment.

extern crate std;

use compliance_country_allow::contract::{CountryAllowContract, CountryAllowContractClient};
use compliance_country_restrict::contract::{
    CountryRestrictContract, CountryRestrictContractClient,
};
use compliance_initial_lockup_period::contract::{
    InitialLockupPeriodContract, InitialLockupPeriodContractClient,
};
use compliance_max_balance::contract::{MaxBalanceContract, MaxBalanceContractClient};
use compliance_supply_limit::contract::{SupplyLimitContract, SupplyLimitContractClient};
use compliance_time_transfers_limits::contract::{
    TimeTransfersLimitsContract, TimeTransfersLimitsContractClient,
};
use compliance_transfer_allow::contract::{TransferAllowContract, TransferAllowContractClient};
use ed25519_dalek::{Signer, SigningKey};
use rwa_claim_issuer_example::contract::{ClaimIssuerContract, ClaimIssuerContractClient};
use rwa_claim_topics_and_issuers_example::contract::{
    ClaimTopicsAndIssuersContract, ClaimTopicsAndIssuersContractClient,
};
use rwa_compliance_example::contract::{ComplianceContract, ComplianceContractClient};
use rwa_identity_example::contract::{IdentityContract, IdentityContractClient};
use rwa_identity_registry_example::contract::{
    IdentityRegistryContract, IdentityRegistryContractClient,
};
use rwa_identity_verifier_example::contract::{
    IdentityVerifierContract, IdentityVerifierContractClient,
};
use rwa_token_example::contract::{RWATokenContract, RWATokenContractClient};
use sha2::{Digest, Sha256};
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    vec,
    xdr::ToXdr,
    Address, Bytes, BytesN, Env, IntoVal, String, Val, Vec,
};
use stellar_tokens::rwa::{
    compliance::{modules::time_transfers_limits::TransferLimit, ComplianceHook},
    identity_registry_storage::{CountryData, CountryRelation, IndividualCountryRelation},
};

pub const TESTNET_PASSPHRASE: &str = "Test SDF Network ; September 2015";
/// Ed25519 claim signing scheme used by the example claim issuer.
pub const SCHEME_ED25519: u32 = 101;
/// Claim topic used for "KYC passed".
pub const TOPIC_KYC: u32 = 1;
/// One whole token with 7 decimals.
pub const UNIT: i128 = 10_000_000;
/// Starting ledger timestamp (seconds) used by every scenario.
pub const START_TIME: u64 = 1_800_000_000;
/// Starting ledger sequence used by every scenario.
pub const START_SEQ: u32 = 1_000;
/// Lock-up period configured on the lock-up module, in ledgers.
pub const LOCKUP_LEDGERS: u32 = 100;
/// Maximum aggregate balance per identity.
pub const MAX_BALANCE: i128 = 500 * UNIT;
/// Supply cap.
pub const SUPPLY_LIMIT: i128 = 1_000 * UNIT;
/// Outgoing transfer cap per identity per window.
pub const TIME_LIMIT_VALUE: i128 = 100 * UNIT;
/// Window length for the time limit, in ledgers (about one day).
pub const TIME_LIMIT_LEDGERS: u32 = 17_280;

pub const COUNTRY_US: u32 = 840;
pub const COUNTRY_DE: u32 = 276;
pub const COUNTRY_KP: u32 = 408;

/// Deterministic, non-public test key. Never the all-zero key from the
/// upstream guide.
pub fn issuer_signing_key(label: &str) -> SigningKey {
    let seed: [u8; 32] = Sha256::digest(std::format!("issuerdesk integration test {label}")).into();
    SigningKey::from_bytes(&seed)
}

pub fn to_std_vec(bytes: &Bytes) -> std::vec::Vec<u8> {
    bytes.iter().collect()
}

pub fn strkey(address: &Address) -> std::string::String {
    let s = address.to_string();
    let mut buf = std::vec![0u8; s.len() as usize];
    s.copy_into_slice(&mut buf);
    std::string::String::from_utf8(buf).unwrap()
}

/// `created_at (u64 BE) || valid_until (u64 BE)`, as decoded by the claim
/// issuer.
pub fn claim_data(created_at: u64, valid_until: u64) -> std::vec::Vec<u8> {
    let mut data = std::vec::Vec::with_capacity(16);
    data.extend_from_slice(&created_at.to_be_bytes());
    data.extend_from_slice(&valid_until.to_be_bytes());
    data
}

/// The canonical claim message:
/// `0x01 || network_id || issuer_xdr || identity_xdr || topic BE || nonce BE ||
/// claim_data`.
pub fn claim_message(
    e: &Env,
    issuer: &Address,
    identity: &Address,
    topic: u32,
    nonce: u32,
    data: &[u8],
) -> std::vec::Vec<u8> {
    let mut msg = std::vec![0x01u8];
    msg.extend_from_slice(&e.ledger().network_id().to_array());
    msg.extend_from_slice(&to_std_vec(&issuer.clone().to_xdr(e)));
    msg.extend_from_slice(&to_std_vec(&identity.clone().to_xdr(e)));
    msg.extend_from_slice(&topic.to_be_bytes());
    msg.extend_from_slice(&nonce.to_be_bytes());
    msg.extend_from_slice(data);
    msg
}

/// Returns `(sig_data, claim_data)` where `sig_data = public_key || signature`.
pub fn sign_claim(
    e: &Env,
    key: &SigningKey,
    issuer: &Address,
    identity: &Address,
    topic: u32,
    created_at: u64,
    valid_until: u64,
) -> (Bytes, Bytes) {
    let data = claim_data(created_at, valid_until);
    let msg = claim_message(e, issuer, identity, topic, 0, &data);
    let sig = key.sign(&msg).to_bytes();
    let mut sig_data = std::vec::Vec::with_capacity(96);
    sig_data.extend_from_slice(&key.verifying_key().to_bytes());
    sig_data.extend_from_slice(&sig);
    (Bytes::from_slice(e, &sig_data), Bytes::from_slice(e, &data))
}

pub fn country_profile(e: &Env, code: u32) -> Val {
    CountryData {
        country: CountryRelation::Individual(IndividualCountryRelation::Residence(code)),
        metadata: None,
    }
    .into_val(e)
}

pub fn citizenship_profile(e: &Env, code: u32) -> Val {
    CountryData {
        country: CountryRelation::Individual(IndividualCountryRelation::Citizenship(code)),
        metadata: None,
    }
    .into_val(e)
}

pub struct Modules<'a> {
    pub country_allow: CountryAllowContractClient<'a>,
    pub country_restrict: CountryRestrictContractClient<'a>,
    pub transfer_allow: TransferAllowContractClient<'a>,
    pub lockup: InitialLockupPeriodContractClient<'a>,
    pub max_balance: MaxBalanceContractClient<'a>,
    pub time_limits: TimeTransfersLimitsContractClient<'a>,
    pub supply_limit: SupplyLimitContractClient<'a>,
}

pub struct Stack<'a> {
    pub env: Env,
    pub admin: Address,
    pub cti: ClaimTopicsAndIssuersContractClient<'a>,
    pub issuer: ClaimIssuerContractClient<'a>,
    pub issuer_key: SigningKey,
    pub irs: IdentityRegistryContractClient<'a>,
    pub verifier: IdentityVerifierContractClient<'a>,
    pub compliance: ComplianceContractClient<'a>,
    pub token: RWATokenContractClient<'a>,
    pub modules: Modules<'a>,
}

/// Which modules to register, and on which hooks, in registration order.
#[derive(Clone, Copy)]
pub struct ModuleSet {
    pub country_allow: bool,
    pub country_restrict: bool,
    pub transfer_allow: bool,
    pub lockup: bool,
    pub max_balance: bool,
    pub time_limits: bool,
    pub supply_limit: bool,
}

impl ModuleSet {
    pub const ALL: ModuleSet = ModuleSet {
        country_allow: true,
        country_restrict: true,
        transfer_allow: true,
        lockup: true,
        max_balance: true,
        time_limits: true,
        supply_limit: true,
    };
    pub const NONE: ModuleSet = ModuleSet {
        country_allow: false,
        country_restrict: false,
        transfer_allow: false,
        lockup: false,
        max_balance: false,
        time_limits: false,
        supply_limit: false,
    };
}

impl<'a> Stack<'a> {
    /// Deploys the complete stack in the order the upstream guide requires:
    /// claim topics, claim issuer, identity registry, verifier, compliance,
    /// token, bindings, then each module (deploy, bind, configure, register).
    pub fn deploy(modules: ModuleSet) -> Stack<'a> {
        let env = Env::default();
        env.mock_all_auths();
        env.cost_estimate().budget().reset_unlimited();
        let network_id: [u8; 32] = Sha256::digest(TESTNET_PASSPHRASE.as_bytes()).into();
        env.ledger().with_mut(|li| {
            li.network_id = network_id;
            li.timestamp = START_TIME;
            li.sequence_number = START_SEQ;
            li.min_persistent_entry_ttl = 1_000_000;
            li.min_temp_entry_ttl = 1_000_000;
            li.max_entry_ttl = 10_000_000;
        });

        let admin = Address::generate(&env);

        let cti_addr = env.register(ClaimTopicsAndIssuersContract, (&admin, &admin));
        let cti = ClaimTopicsAndIssuersContractClient::new(&env, &cti_addr);
        cti.add_claim_topic(&TOPIC_KYC, &admin);

        let issuer_addr = env.register(ClaimIssuerContract, (&admin,));
        let issuer = ClaimIssuerContractClient::new(&env, &issuer_addr);
        let issuer_key = issuer_signing_key("issuer");
        cti.add_trusted_issuer(&issuer_addr, &vec![&env, TOPIC_KYC], &admin);
        issuer.allow_key(
            &Bytes::from_slice(&env, &issuer_key.verifying_key().to_bytes()),
            &cti_addr,
            &TOPIC_KYC,
        );

        let irs_addr = env.register(IdentityRegistryContract, (&admin, &admin));
        let irs = IdentityRegistryContractClient::new(&env, &irs_addr);

        let verifier_addr =
            env.register(IdentityVerifierContract, (&admin, &admin, &irs_addr, &cti_addr));
        let verifier = IdentityVerifierContractClient::new(&env, &verifier_addr);

        let compliance_addr = env.register(ComplianceContract, (&admin, &admin));
        let compliance = ComplianceContractClient::new(&env, &compliance_addr);

        let token_addr = env.register(
            RWATokenContract,
            (
                String::from_str(&env, "Demo Property Fund"),
                String::from_str(&env, "DPF"),
                &admin,
                &admin,
                &compliance_addr,
                &verifier_addr,
            ),
        );
        let token = RWATokenContractClient::new(&env, &token_addr);
        irs.bind_token(&token_addr, &admin);
        compliance.bind_token(&token_addr, &admin);

        let country_allow = CountryAllowContractClient::new(
            &env,
            &env.register(CountryAllowContract, (&admin, &admin)),
        );
        let country_restrict = CountryRestrictContractClient::new(
            &env,
            &env.register(CountryRestrictContract, (&admin, &admin)),
        );
        let transfer_allow = TransferAllowContractClient::new(
            &env,
            &env.register(TransferAllowContract, (&admin, &admin)),
        );
        let lockup = InitialLockupPeriodContractClient::new(
            &env,
            &env.register(InitialLockupPeriodContract, (&admin, &admin)),
        );
        let max_balance = MaxBalanceContractClient::new(
            &env,
            &env.register(MaxBalanceContract, (&admin, &admin)),
        );
        let time_limits = TimeTransfersLimitsContractClient::new(
            &env,
            &env.register(TimeTransfersLimitsContract, (&admin, &admin)),
        );
        let supply_limit = SupplyLimitContractClient::new(
            &env,
            &env.register(SupplyLimitContract, (&admin, &admin)),
        );

        let stack = Stack {
            env,
            admin,
            cti,
            issuer,
            issuer_key,
            irs,
            verifier,
            compliance,
            token,
            modules: Modules {
                country_allow,
                country_restrict,
                transfer_allow,
                lockup,
                max_balance,
                time_limits,
                supply_limit,
            },
        };
        stack.configure_modules(modules);
        stack
    }

    fn configure_modules(&self, set: ModuleSet) {
        let e = &self.env;
        let admin = &self.admin;
        let token = &self.token.address;
        let compliance = &self.compliance.address;
        let irs = &self.irs.address;
        let m = &self.modules;

        // Each module is fully configured before it is registered on its hooks.
        if set.country_allow {
            m.country_allow.set_compliance_address(token, compliance, admin);
            m.country_allow.set_identity_registry_storage(token, irs, admin);
            m.country_allow.add_allowed_country(token, &COUNTRY_US, admin);
            self.register(
                &m.country_allow.address,
                &[ComplianceHook::Transferred, ComplianceHook::Created],
            );
        }
        if set.country_restrict {
            m.country_restrict.set_compliance_address(token, compliance, admin);
            m.country_restrict.set_identity_registry_storage(token, irs, admin);
            m.country_restrict.add_country_restriction(token, &COUNTRY_KP, admin);
            self.register(
                &m.country_restrict.address,
                &[ComplianceHook::Transferred, ComplianceHook::Created],
            );
        }
        if set.transfer_allow {
            m.transfer_allow.set_compliance_address(token, compliance, admin);
            self.register(&m.transfer_allow.address, &[ComplianceHook::Transferred]);
        }
        if set.lockup {
            m.lockup.set_compliance_address(token, compliance, admin);
            m.lockup.set_lockup_period(token, &LOCKUP_LEDGERS, admin);
            self.register(
                &m.lockup.address,
                &[ComplianceHook::Transferred, ComplianceHook::Created, ComplianceHook::Destroyed],
            );
        }
        if set.max_balance {
            m.max_balance.set_compliance_address(token, compliance, admin);
            m.max_balance.set_identity_registry_storage(token, irs, admin);
            m.max_balance.set_max_balance(token, &MAX_BALANCE, admin);
            self.register(
                &m.max_balance.address,
                &[ComplianceHook::Transferred, ComplianceHook::Created, ComplianceHook::Destroyed],
            );
        }
        if set.time_limits {
            m.time_limits.set_compliance_address(token, compliance, admin);
            m.time_limits.set_identity_registry_storage(token, irs, admin);
            m.time_limits.set_time_transfer_limit(
                token,
                &TransferLimit {
                    limit_duration: TIME_LIMIT_LEDGERS,
                    limit_value: TIME_LIMIT_VALUE,
                },
                admin,
            );
            self.register(&m.time_limits.address, &[ComplianceHook::Transferred]);
        }
        if set.supply_limit {
            m.supply_limit.set_compliance_address(token, compliance, admin);
            m.supply_limit.set_supply_limit(token, &SUPPLY_LIMIT, admin);
            self.register(
                &m.supply_limit.address,
                &[ComplianceHook::Created, ComplianceHook::Destroyed],
            );
        }
        let _ = e;
    }

    pub fn register(&self, module: &Address, hooks: &[ComplianceHook]) {
        for hook in hooks {
            self.compliance.add_module_to(hook, module, &self.admin);
        }
    }

    /// Creates a wallet with an identity contract, a valid KYC claim from the
    /// trusted issuer, and the given country profiles in the registry.
    pub fn onboard(&self, profiles: &[Val], claim_valid_for: u64) -> (Address, Address) {
        let e = &self.env;
        let wallet = Address::generate(e);
        let identity = self.new_identity(&wallet);
        self.add_kyc_claim(&identity, &self.issuer.address, &self.issuer_key, claim_valid_for);
        self.register_identity(&wallet, &identity, profiles);
        (wallet, identity)
    }

    pub fn new_identity(&self, owner: &Address) -> Address {
        self.env.register(IdentityContract, (owner,))
    }

    pub fn add_kyc_claim(
        &self,
        identity: &Address,
        issuer: &Address,
        key: &SigningKey,
        valid_for: u64,
    ) -> BytesN<32> {
        let e = &self.env;
        let now = e.ledger().timestamp();
        let (sig, data) = sign_claim(e, key, issuer, identity, TOPIC_KYC, now, now + valid_for);
        IdentityContractClient::new(e, identity).add_claim(
            &TOPIC_KYC,
            &SCHEME_ED25519,
            issuer,
            &sig,
            &data,
            &String::from_str(e, ""),
        )
    }

    pub fn register_identity(&self, wallet: &Address, identity: &Address, profiles: &[Val]) {
        let e = &self.env;
        let mut list: Vec<Val> = Vec::new(e);
        for p in profiles {
            list.push_back(*p);
        }
        self.irs.add_identity(wallet, identity, &list, &self.admin);
    }

    pub fn us(&self) -> std::vec::Vec<Val> {
        std::vec![country_profile(&self.env, COUNTRY_US)]
    }

    pub fn advance_ledgers(&self, ledgers: u32) {
        self.env.ledger().with_mut(|li| {
            li.sequence_number += ledgers;
            li.timestamp += u64::from(ledgers) * 5;
        });
    }
}
