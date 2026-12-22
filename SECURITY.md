# Security

IssuerDesk is **testnet-only, unaudited** software. The contracts are the
OpenZeppelin stellar-contracts v0.8.0 examples, which have not been audited
for this use. Do not use IssuerDesk, its contracts or any key it creates with
real assets.

## Reporting a vulnerability

Please report privately through GitHub: open the repository's **Security**
tab and choose **Report a vulnerability**. Do not open a public issue for a
security problem.

Include what you found, how to reproduce it, and what an attacker could do.
We aim to reply within 7 days and to agree a disclosure date with you.

## In scope

- The web app (`apps/web`): anything that could leak a key, sign something
  the user did not see, or show a wrong result for a transfer check or the
  health check.
- The SDK and CLI (`packages/`): argument encoding, claim signing, key file
  encryption, deployment plans that could act on the wrong contract.
- The scripts and workflows in this repository.

Bugs in the OpenZeppelin contracts themselves should go to
[OpenZeppelin/stellar-contracts](https://github.com/OpenZeppelin/stellar-contracts/security).

## How IssuerDesk handles keys

- There is no server-side code. Nothing is sent anywhere except signed
  transactions and read requests to the Stellar RPC.
- The admin signs through a browser wallet, or on testnet with a key held in
  the tab's memory only.
- The issuer key that signs investor proofs is separate from the admin key,
  kept in memory, and leaves the tab only as a file encrypted with a password
  (PBKDF2-SHA256 with 310 000 iterations, AES-256-GCM).
- Nothing secret is written to browser storage. Deployment settings, notes
  and transaction hashes are.
- The CLI keeps testnet keys in `.issuerdesk/<network>/keys.json`
  (git-ignored, mode 0600).
