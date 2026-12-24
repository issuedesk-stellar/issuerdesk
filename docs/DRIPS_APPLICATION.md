# Drips Wave application: IssuerDesk

Prepared for the Stellar Drips Wave. Submit this repository on its own.
Apply once, when every line of the definition of done in the project brief is
true: a rejected repository uses a slot and cannot be resubmitted, only
appealed.

## Planned issues

IssuerDesk already deploys, inspects and operates SEP-57 regulated tokens on
the unchanged OpenZeppelin stellar-contracts v0.8.0 stack, and explains every
transfer refusal before signing. Wave work will widen what an issuer can do
at scale and make the checker usable outside the console. The first issues
are in four areas, each written in `docs/issues/` with context, done criteria,
files and test steps:

- **Scale for issuers:** batch investor import from CSV with a dry run (01),
  batch mint with pre-checks and resumable runs (02), USDC dividend
  distribution pro rata with trustline checks (03), a proof expiry calendar
  (05) and a holder list with concentration chart (08).
- **Safer operations:** multi-signature approval for forced transfers, burns
  and recovery (04), a role management page (14), document hashes recorded on
  chain without publishing documents (06).
- **The checker for others:** an embeddable checker widget for wallets and
  marketplaces (11) and an HTTP example for exchanges (12).
- **Clarity and reach:** a country picker with ISO names (09), a readable PDF
  of a token's rules (10), side-by-side comparison of two rule sets (07),
  sample rule presets with sources (18), a resource cost table (17), a
  keyboard and screen-reader review (16), a Spanish translation (15), and a
  migration guide for the next OpenZeppelin release (13).

Each issue fits in a one-week Wave and improves a product that already works.

## Previous participation

To be completed by the maintainer.

## Supporting links (up to 10)

Real links:

1. Demo token on the explorer: https://stellar.expert/explorer/testnet/contract/CCH2BYEAWHFPKK2KPC7MKORQATV5UX54F57CASC3C4FSKXUEVUDDU75S
2. Compliance contract with seven rule modules: https://stellar.expert/explorer/testnet/contract/CAECTA43RMYZ5G7MC57HHSTLBEYTZ4HG6NRCYRXFUATBVNKMOTKPXBMU
3. A transfer that succeeded after the country rule was fixed: https://stellar.expert/explorer/testnet/tx/d448c5a6bcda4df73fc7d094c62d1ddb692330bc95c181c49d0774bf567f5d78
4. A wallet recovery that moved a frozen balance: https://stellar.expert/explorer/testnet/tx/44ec888711a5bb9df38fe61f199eb8aacb97402deee5965bfd14467858e313d6
5. Repository: https://github.com/issuedesk-stellar/issuerdesk
6. Starter issues (18, with done criteria and test steps): https://github.com/issuedesk-stellar/issuerdesk/issues?q=is%3Aissue+label%3A%22starter+issue%22
7. Architecture and decisions: https://github.com/issuedesk-stellar/issuerdesk/blob/main/docs/ARCHITECTURE.md and https://github.com/issuedesk-stellar/issuerdesk/blob/main/docs/DECISIONS.md

8. Live demo (testnet, works without a wallet): https://issuerdesk-five.vercel.app

Add when it exists (do not invent it before):

9. A short demo video of the main flow, if one is recorded.
