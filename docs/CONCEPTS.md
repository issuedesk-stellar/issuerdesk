# Concepts

A short guide to regulated tokens on Stellar and the words IssuerDesk uses.
The same material, with links into the app, is on the `/docs` page.

## Regulated token (SEP-57)

A token that moves only between wallets that meet the issuer's rules. It
follows SEP-57, Stellar's version of the T-REX standard (ERC-3643).
IssuerDesk uses the OpenZeppelin stellar-contracts v0.8.0 examples. Amounts
have 7 decimals and are always handled as integers (`bigint` / `i128`).

## The contracts

| Contract | Holds |
|---|---|
| Token | Balances, frozen wallets, frozen amounts, the pause flag. Points to a compliance contract and an identity verifier. |
| Identity verifier | Checks that a wallet has an identity with every required proof. Points to the identity registry and the claim topics contract. |
| Identity registry | Wallet → identity contract, and the countries recorded for each identity. |
| Claim topics and issuers | Required proof topics, and which claim issuers are trusted for each. |
| Claim issuer | Decides whether a proof it signed is valid: key allowed, not expired, not revoked. |
| Identity | One per investor. Holds that investor's proofs. Owned by the account that created it. |
| Compliance | Runs the rule modules registered on each hook: transfers, mints, burns. |
| Rule module | One rule. Some keep totals and must be bound to the compliance contract. |

Links go both ways: the token must be bound to the compliance contract and the
identity registry, and modules that keep totals must know the compliance
address. The health check on the overview reports any missing link.

## Identity, proof and issuer key

A **proof** (claim) is a statement signed by an issuer key: "this identity
passed check *topic* and the statement is valid from *created* until
*expires*". IssuerDesk puts nothing else in it: no names, documents or birth
dates. The **issuer key** is an Ed25519 key, separate from the admin wallet,
that the claim issuer contract has been told to accept for a topic.

## What a transfer checks

In this order; the first failure stops the transfer:

1. Token not paused (1000).
2. Sender and recipient not frozen (302).
3. Sender has enough unfrozen tokens (303).
4. Sender, then recipient, registered (321) with a valid proof for every topic (304).
5. Every module registered on the transfer hook, in order.

A mint checks steps 1, 2 (recipient), 4 (recipient) and the mint hook's
modules. Forced transfers and recoveries skip the pause and freeze checks and
verify only the recipient's identity. Rule modules do not refuse them; modules
that keep totals update their books.

## Rule modules

| Rule | Refuses with | Hooks |
|---|---|---|
| Country allow list | 386: recipient has no allowed country | transfers, mints |
| Country restrictions | 387: recipient has a restricted country | transfers, mints |
| Transfer allowlist | 388: neither side is on the list | transfers |
| Lock-up period | 399: tokens still locked after mint | transfers, mints, burns |
| Maximum balance | 393: identity would hold more than the maximum | transfers, mints, burns |
| Supply limit | 394: supply would pass the limit | mints, burns |
| Time-based transfer limit | 383: identity would send more than the limit in the window | transfers |

Modules that keep totals refuse every call with 398 until they are bound to
the compliance contract.

## Roles

| Action | Needs |
|---|---|
| Mint, burn, freeze, partial freeze, forced transfer, recover balance | Manager role on the token |
| Pause, unpause | Admin of the token |
| Register an investor, recover an identity | Manager role on the identity registry |
| Add or remove a rule module | Manager role on the compliance contract |
| Change a rule's settings | Manager role on that module |
| Allow an issuer key | Owner of the claim issuer |
| Add a proof | Owner of the identity contract |
| Send tokens | The sending wallet |

## Storage time to live (TTL)

Contract data on Stellar is rented. When an entry's TTL runs out it is
archived, and calls fail until it is restored. New testnet contracts live
about 7 days. IssuerDesk shows the TTL of every contract, extends it on
request, and restores archived entries automatically before a transaction
that needs them.

## Events and the audit log

Contracts emit an event for every change. IssuerDesk builds the log from
these events only. Stellar RPC keeps events for about 7 days (around 120 960
ledgers on testnet), so a log read from RPC alone is complete only from that
point. Export it regularly; the demo token's log is exported by a scheduled
workflow.

## Testnet only

IssuerDesk runs on the Stellar testnet. The contracts are unaudited examples.
This is software, not legal advice; using it does not make a token legally
compliant.
