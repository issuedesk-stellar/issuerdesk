# IssuerDesk

A web console for issuers to deploy and run SEP-57 regulated tokens on
Stellar (OpenZeppelin stellar-contracts v0.8.0), and to see exactly why a
transfer would be refused. **Testnet, unaudited.**

[![CI](https://github.com/issuedesk-stellar/issuerdesk/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/issuedesk-stellar/issuerdesk/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

## Proof: the demo token on testnet

**Live demo: https://issuerdesk-five.vercel.app** (testnet, unaudited; no wallet needed to look around).

A demo token was deployed on testnet with this repository's own script
(`scripts/deploy-testnet.sh`) on 22 December 2026, starting at ledger
6379061. Every address and hash below comes from
[`deployments/testnet.json`](./deployments/testnet.json). The three investors
are made-up demo data.

| Contract | Address |
|---|---|
| Token: IssuerDesk Demo Property Fund (DEMO) | [`CCH2BYEAWHFPKK2KPC7MKORQATV5UX54F57CASC3C4FSKXUEVUDDU75S`](https://stellar.expert/explorer/testnet/contract/CCH2BYEAWHFPKK2KPC7MKORQATV5UX54F57CASC3C4FSKXUEVUDDU75S) |
| Compliance | [`CAECTA43RMYZ5G7MC57HHSTLBEYTZ4HG6NRCYRXFUATBVNKMOTKPXBMU`](https://stellar.expert/explorer/testnet/contract/CAECTA43RMYZ5G7MC57HHSTLBEYTZ4HG6NRCYRXFUATBVNKMOTKPXBMU) |
| Identity verifier | [`CCYMUJY57YYASTAR3QKWL6CMABJPOGIJZKTK6UYH5WMLNSPHGLFYMDIF`](https://stellar.expert/explorer/testnet/contract/CCYMUJY57YYASTAR3QKWL6CMABJPOGIJZKTK6UYH5WMLNSPHGLFYMDIF) |
| Identity registry | [`CCNBUBMSO4XJ5VI6LUCUIPXD2QMIGU4PO4H5KILLANKOC7ZHFTOHKVJY`](https://stellar.expert/explorer/testnet/contract/CCNBUBMSO4XJ5VI6LUCUIPXD2QMIGU4PO4H5KILLANKOC7ZHFTOHKVJY) |
| Claim topics and issuers | [`CCFGRFCNFVGSVGMHKEZXPK2A4P5TMJJLUEONTXG3VLUKKJKIV3O6PTKE`](https://stellar.expert/explorer/testnet/contract/CCFGRFCNFVGSVGMHKEZXPK2A4P5TMJJLUEONTXG3VLUKKJKIV3O6PTKE) |
| Claim issuer | [`CBBX676EFDDR3JR34EELT47XBOXRDROVCCGPGK4BVCMWCVY27AZD6UM6`](https://stellar.expert/explorer/testnet/contract/CBBX676EFDDR3JR34EELT47XBOXRDROVCCGPGK4BVCMWCVY27AZD6UM6) |
| Rule: country allow list | [`CBONERKN7KMEATKCM5FQPYMWFV7AMXW7W6FONY2SYMJAVEQ43KZYPCJR`](https://stellar.expert/explorer/testnet/contract/CBONERKN7KMEATKCM5FQPYMWFV7AMXW7W6FONY2SYMJAVEQ43KZYPCJR) |
| Rule: country restrictions | [`CBTXVXFE2YJU5USDTJPZMQ5CYXG2RF4VSX7HHKY5Q7HAPZ25SXPG6NX5`](https://stellar.expert/explorer/testnet/contract/CBTXVXFE2YJU5USDTJPZMQ5CYXG2RF4VSX7HHKY5Q7HAPZ25SXPG6NX5) |
| Rule: transfer allowlist | [`CDPGZ3U4USO2H5OZEZYMX5OUVRU4ZR4VQHKGUFRAWPYZTPFY3XPNI3KZ`](https://stellar.expert/explorer/testnet/contract/CDPGZ3U4USO2H5OZEZYMX5OUVRU4ZR4VQHKGUFRAWPYZTPFY3XPNI3KZ) |
| Rule: lock-up period | [`CBNRGMBGYJYESHRSI3QASO5K5NYMAGQWLV7IYBCUC7B2MWDXJGJSCD2I`](https://stellar.expert/explorer/testnet/contract/CBNRGMBGYJYESHRSI3QASO5K5NYMAGQWLV7IYBCUC7B2MWDXJGJSCD2I) |
| Rule: maximum balance | [`CAETREKXV6WFMFMH35EFZ4KRMM7RR5ZX72ZRPK6GZUWFGEYKYK64IYAD`](https://stellar.expert/explorer/testnet/contract/CAETREKXV6WFMFMH35EFZ4KRMM7RR5ZX72ZRPK6GZUWFGEYKYK64IYAD) |
| Rule: supply limit | [`CDZJ6QO3ZJRJZ44TMKUIN5DBGFMPZADF4NLZ5HAXJMDVF53JGSVDMIHY`](https://stellar.expert/explorer/testnet/contract/CDZJ6QO3ZJRJZ44TMKUIN5DBGFMPZADF4NLZ5HAXJMDVF53JGSVDMIHY) |
| Rule: time-based transfer limit | [`CDRGPEWKED6MI5X57JONWW5H6I63BGVSVXFYZMBP55CWZBRV6CKHFI7R`](https://stellar.expert/explorer/testnet/contract/CDRGPEWKED6MI5X57JONWW5H6I63BGVSVXFYZMBP55CWZBRV6CKHFI7R) |

The main flow ran on testnet after 74 setup transactions:

| Step | Result |
|---|---|
| Mint 1,000 DEMO to demo investor A | [`f5b6675e…`](https://stellar.expert/explorer/testnet/tx/f5b6675e57460de9ba7adfdc918d148f2e6d6618411a930e63581e7da7a2b3f4) |
| Mint 500 DEMO to demo investor B | [`1654f27d…`](https://stellar.expert/explorer/testnet/tx/1654f27d9447654272bb6fae42fa113b0f4773b5e5751de0965a4b657d0dc97d) |
| Transfer 100 DEMO from A to C (Brazil) | Refused before signing: CountryNotAllowed (386) |
| Fix: allow country 76 (Brazil) | [`66cc33e0…`](https://stellar.expert/explorer/testnet/tx/66cc33e07485edea0acded732c1e55feae2806e089cad73457719899e72c4209) |
| Transfer 100 DEMO from A to C | [`d448c5a6…`](https://stellar.expert/explorer/testnet/tx/d448c5a6bcda4df73fc7d094c62d1ddb692330bc95c181c49d0774bf567f5d78) |
| Freeze 20 DEMO of investor C | [`990b5824…`](https://stellar.expert/explorer/testnet/tx/990b5824941d44cc7cb050f71584d16c87297fc3d44b699e59f9cade49df3117) |
| Freeze investor B's wallet | [`2af28da8…`](https://stellar.expert/explorer/testnet/tx/2af28da87aa3a9be46a3e864d5b48fb016d75193b60dc00ef78cee591f6c6626) |
| Move B's identity to a new wallet | [`92b7253d…`](https://stellar.expert/explorer/testnet/tx/92b7253d5fbd0ad4b464425ef3343cd308521d3536af32cb647cbf5869d78d4a) |
| Recover B's 500 DEMO to the new wallet | [`44ec8887…`](https://stellar.expert/explorer/testnet/tx/44ec888711a5bb9df38fe61f199eb8aacb97402deee5965bfd14467858e313d6) |

## Screenshots

The demo token, opened with no wallet connected:

![Overview: token, identity, rules, health check and contracts](./docs/images/overview.png)

The transfer checker explains a refusal and confirms it by simulation:

![Transfer checker: every check in contract order, with a suggested fix](./docs/images/transfer-check.png)

The audit log, built from chain events:

![Audit log with filters and CSV export](./docs/images/audit-log.png)

## How it differs

SEP-57 is Stellar's draft standard for regulated tokens (based on T-REX /
ERC-3643). OpenZeppelin wrote the contracts, but setting up one token from
their example guide takes dozens of separate CLI commands. IssuerDesk:

- **works with the standard contracts**, unchanged, so it can open and manage
  any token deployed on the OpenZeppelin v0.8.0 RWA stack, not only its own;
- **deploys the whole stack from the browser**, lists every transaction
  before signing, and resumes from the chain if it stops halfway;
- **explains refusals**: it checks a transfer rule by rule, in contract order,
  with a suggested fix, then confirms with a network simulation.

Other open-source RWA projects on Stellar, read on 22 December 2026:

| Project | What it is | Compared with IssuerDesk |
|---|---|---|
| [nexus-rwa-web](https://github.com/NexusRWA/nexus-rwa-web) | Next.js app for its own four contracts: asset registry, asset token, KYC allowlist compliance, dividends. | Has dividend distribution and an investor portfolio, which IssuerDesk does not. Its compliance is a KYC allowlist in its own contracts, not the SEP-57 identity, proof and rule-module stack. |
| [Veritoken](https://github.com/VERITOKEN-xx/Veritoken) | Kit of its own Soroban contracts (soroban-sdk 22): SEP-41 token with KYC registry and compliance engine, plus invoice, property and carbon-credit templates, an SDK and a frontend. | Broader asset templates. Its contracts are its own design, not the SEP-57 / OpenZeppelin stack, so tokens from one cannot be managed by the other. |
| [strata-vault-kit](https://github.com/BootNodeDev/strata-vault-kit) | White-label, compliance-gated vault built on the same OpenZeppelin 0.8.0 libraries: deposits and redemptions priced by NAV attestations. | A different product: an investment vault around one fund. IssuerDesk is a console for the regulated token itself: identities, rules, operations and explanations. |

## Quick start

You need Node 22.12 or later and pnpm 10.

```bash
git clone https://github.com/issuedesk-stellar/issuerdesk.git
```

```bash
cd issuerdesk
```

```bash
pnpm install
```

```bash
pnpm dev
```

Open http://localhost:3000 and choose the demo token. It works without a
wallet. To try operations, open the wallet menu and choose **Create and fund a
new testnet key**, then use **Deploy** to create your own token: your key
becomes its admin.

The CLI works on the same token:

```bash
node packages/cli/dist/index.js discover CCH2BYEAWHFPKK2KPC7MKORQATV5UX54F57CASC3C4FSKXUEVUDDU75S
```

```bash
node packages/cli/dist/index.js check CCH2BYEAWHFPKK2KPC7MKORQATV5UX54F57CASC3C4FSKXUEVUDDU75S --from GATNMJVRTIUGON5QZEEMCNQKLVB72WAHMA3ESXDRRYGNE2VHRAOPC2QI --to GBASIQDKMEUV5KJMEM4XAJEATJQ5XM3M6UE7NRJAXYSWTKLTGVLSAAUB --amount 95
```

## Architecture

```mermaid
flowchart TB
  subgraph Browser
    Web["apps/web<br/>Next.js, client only"]
    Wallet["Stellar Wallets Kit<br/>or in-tab testnet key"]
    Issuer["Issuer key<br/>(memory only)"]
  end
  CLI["packages/cli"]
  SDK["packages/sdk<br/>plans · discovery · checker · events · claims · roles"]
  RPC["Stellar RPC<br/>(testnet)"]
  subgraph Contracts["OpenZeppelin v0.8.0 RWA contracts"]
    Token --> Compliance
    Token --> Verifier["Identity verifier"]
    Verifier --> Registry["Identity registry"]
    Verifier --> Topics["Claim topics and issuers"]
    Topics --> ClaimIssuer["Claim issuer"]
    Registry --> Identity["Identity (per investor)"]
    Compliance --> Modules["7 rule modules"]
  end
  Web --> SDK
  CLI --> SDK
  Web -. sign .-> Wallet
  Web -. sign proofs .-> Issuer
  SDK --> RPC --> Contracts
```

There is no server. More in [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md);
choices and their reasons in [docs/DECISIONS.md](./docs/DECISIONS.md).

## Reference

### Pages

| Page | What you can do |
|---|---|
| `/` | Open the demo token or any token by address. |
| `/deploy` | Deploy a token with its identity stack and chosen rules; resume a stopped deployment. |
| `/token/[id]` | Overview, health check (every link, binding, TTL and code hash), extend storage. |
| `/token/[id]/investors` | Registered investors and their proofs; onboard an investor with a proof signed by your issuer key. |
| `/token/[id]/rules` | View, configure, add and remove rule modules. |
| `/token/[id]/check` | Check a transfer or mint before anyone signs. |
| `/token/[id]/operations` | Send, mint, burn, freeze, partial freeze, forced transfer, recovery, pause. |
| `/token/[id]/log` | Audit log from chain events, filters, CSV export. |
| `/docs` | How regulated tokens and IssuerDesk work. |

### CLI (`packages/cli`)

| Command | Does |
|---|---|
| `demo-setup [--network] [--fresh]` | Deploys the demo token and runs the main flow; resumable. |
| `discover <token> [--json]` | Finds every linked contract and checks the wiring. Exits 1 on errors. |
| `check <token> --to --amount [--from] [--mint] [--json]` | Explains and simulates a transfer or mint. Exits 1 when refused. |
| `extend-ttl <token> [--days] [--extra] [--fund-payer]` | Extends storage TTL of a token's contracts and code. |
| `log-export <token> --out <file> [--csv] [--from]` | Saves chain events to a JSON file, merging with what it holds. |

### SDK (`packages/sdk`)

`buildDeployPlan`, `addModulePlan`, `onboardingSteps` and `runPlan` (resumable
deployment); `discoverToken`; `checkTransfer`, `readTransferState`,
`evaluate`; `fetchLog`, `filterLog`, `logToCsv`; `signClaim`; `readRoles`;
call builders for every contract function used (`tokenCalls`,
`registryCalls`, `complianceCalls`, `moduleCalls`, ...). The contracts
themselves are documented in [contracts/NOTICE.md](./contracts/NOTICE.md) and
[docs/CONCEPTS.md](./docs/CONCEPTS.md).

## Tests

```bash
cargo test --workspace
```

Upstream contract tests, and a full-stack integration test that runs the main
flow and generates 26 transfer-checker cases from the real contracts.

```bash
pnpm build:packages && pnpm test
```

SDK, CLI and web unit tests: deployment resumes after stopping at every step,
discovery reports each missing binding, the checker matches every contract
case, role checks, proof signing matches the contract, log decoding and CSV.

End-to-end tests (Playwright) run the main flow in a browser against a local
network: deploy, onboard two investors, mint, a refused transfer, the fix, the
transfer, a freeze and a recovery. See [CONTRIBUTING.md](./CONTRIBUTING.md#end-to-end-tests)
for the commands. CI runs all of these on every push; live testnet tests run
weekly in a separate workflow.

## Limits and security status

- **Testnet only, unaudited.** The contracts are OpenZeppelin's examples and
  have not been audited for this use. Do not use with real assets.
- **This is software, not legal advice.** Using it does not make a token
  legally compliant.
- No personal data: IssuerDesk never collects names, documents or birth
  dates. On chain go only wallets, numeric country codes and proofs with
  validity dates. Everything on chain is public.
- Keys stay in the browser tab; the issuer key leaves it only as an encrypted
  file. See [SECURITY.md](./SECURITY.md).
- Stellar RPC keeps about 7 days of events; a log read live is complete only
  from then, and the page says so. The demo log is exported daily.
- Countries are numeric ISO codes; the investor list is rebuilt from registry
  events.
- Only the seven OpenZeppelin rule modules are understood; other modules are
  reported as unknown, and the simulation decides.

## Contributing

Read [CONTRIBUTING.md](./CONTRIBUTING.md). Starter tasks, each with context,
done criteria, files and test steps, are in [docs/issues](./docs/issues) and
in the repository's [open issues](https://github.com/issuedesk-stellar/issuerdesk/issues).

MIT licensed. The contracts in `contracts/` are © OpenZeppelin, MIT.
