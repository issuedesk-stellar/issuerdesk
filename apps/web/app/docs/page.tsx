import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "How it works" };

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 space-y-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="space-y-2 text-sm leading-6 text-slate-800">{children}</div>
    </section>
  );
}

const TOC = [
  ["what", "What a regulated token is"],
  ["contracts", "The contracts"],
  ["identity", "Identities and proofs"],
  ["transfer", "What happens on a transfer"],
  ["rules", "The seven rules"],
  ["roles", "Roles"],
  ["operations", "Operations"],
  ["checker", "The transfer checker"],
  ["log", "The audit log"],
  ["storage", "Storage time to live"],
  ["privacy", "Privacy and keys"],
  ["limits", "Limits of this software"],
] as const;

export default function Docs() {
  return (
    <div className="grid gap-8 lg:grid-cols-[14rem_1fr]">
      <nav aria-label="On this page" className="text-sm lg:sticky lg:top-4 lg:self-start">
        <p className="mb-2 font-medium">On this page</p>
        <ul className="space-y-1">
          {TOC.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="text-brand-700 hover:underline">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <article className="max-w-3xl space-y-8">
        <h1 className="text-2xl font-semibold">How it works</h1>

        <Section id="what" title="What a regulated token is">
          <p>
            A regulated token (SEP-57, based on the T-REX standard) is a token that only moves between wallets that meet the issuer&apos;s rules. Every wallet that holds it must
            be linked to an identity, the identity must hold valid proofs signed by an issuer the token trusts, and each transfer must pass a set of rule modules. The issuer can
            also freeze wallets, freeze part of a balance, force a transfer and recover a lost wallet.
          </p>
          <p>IssuerDesk uses the OpenZeppelin stellar-contracts v0.8.0 example contracts without changes to their logic.</p>
        </Section>

        <Section id="contracts" title="The contracts">
          <ul className="list-disc space-y-1 pl-5">
            <li><strong>Token</strong>: balances, freezes, pause, recovery. Points to a compliance contract and an identity verifier.</li>
            <li><strong>Identity verifier</strong>: checks that a wallet has an identity with every required proof. Points to the identity registry and the claim topics contract.</li>
            <li><strong>Identity registry</strong>: maps each wallet to its identity contract and its countries.</li>
            <li><strong>Claim topics and issuers</strong>: which proof topics are required (for example 1 for KYC) and which claim issuers are trusted for each.</li>
            <li><strong>Claim issuer</strong>: says whether a proof is valid: signed by an allowed key, not expired, not revoked.</li>
            <li><strong>Identity</strong>: one per investor; holds that investor&apos;s proofs.</li>
            <li><strong>Compliance</strong>: runs the rule modules registered for transfers, mints and burns.</li>
            <li><strong>Rule modules</strong>: each enforces one rule for one or more tokens.</li>
          </ul>
          <p>
            The links must point both ways: the token is bound to the compliance contract and the identity registry, and stateful modules are bound to the compliance contract.
            The health check on each token&apos;s overview reports any link that is missing.
          </p>
        </Section>

        <Section id="identity" title="Identities and proofs">
          <p>
            You check an investor off-chain however your process requires. IssuerDesk then records only what the contracts need: the wallet, a numeric country code, and a proof
            for each required topic. A proof contains its creation and expiry time and an Ed25519 signature by your issuer key over the network, the claim issuer, the identity
            and the topic. It holds no name, document or date of birth.
          </p>
          <p>A proof stops counting when it expires, when the claim issuer stops allowing the key that signed it, or when the issuer stops being trusted for that topic.</p>
        </Section>

        <Section id="transfer" title="What happens on a transfer">
          <ol className="list-decimal space-y-1 pl-5">
            <li>The token is not paused (error 1000).</li>
            <li>Neither wallet is frozen (302).</li>
            <li>The sender has enough unfrozen tokens (303).</li>
            <li>The sender, then the recipient, is registered (321) and holds a valid proof for every required topic (304).</li>
            <li>Each rule module registered for transfers runs in order; the first refusal stops the transfer.</li>
          </ol>
          <p>A mint runs the same steps for the recipient only, then the modules registered for mints. Forced transfers and recoveries skip the pause and freeze checks and check only the recipient&apos;s identity; rule modules do not refuse them, and modules that keep totals update their books.</p>
        </Section>

        <Section id="rules" title="The seven rules">
          <ul className="list-disc space-y-1 pl-5">
            <li><strong>Country allow list</strong> (386): the recipient needs at least one allowed country. An empty list refuses everyone.</li>
            <li><strong>Country restrictions</strong> (387): a recipient with any restricted country is refused.</li>
            <li><strong>Transfer allowlist</strong> (388): the sender or the recipient must be on the list.</li>
            <li><strong>Lock-up period</strong> (399): minted tokens cannot move until a number of ledgers has passed.</li>
            <li><strong>Maximum balance</strong> (393): caps what one identity holds across its wallets. Added to a token that already has holders, it must first load their balances, or transfers fail with 392.</li>
            <li><strong>Supply limit</strong> (394): caps total supply on mint.</li>
            <li><strong>Time-based transfer limit</strong> (383): caps what one identity sends within a window of ledgers.</li>
          </ul>
          <p>The lock-up, maximum balance, supply and time-limit modules keep running totals and refuse calls (398) until they are bound to the token&apos;s compliance contract.</p>
        </Section>

        <Section id="roles" title="Roles">
          <p>
            Each contract has an admin and a manager role. Minting, burning, freezing, forced transfers, recovery, registering identities and configuring rules need the
            manager role on the contract concerned. Pausing and binding modules need the admin. Proofs are added by the identity&apos;s owner, and signing keys are allowed by
            the claim issuer&apos;s owner. IssuerDesk shows the role each action needs and checks your wallet before offering the button.
          </p>
        </Section>

        <Section id="operations" title="Operations">
          <p>
            Mint, burn, freeze and unfreeze a wallet, freeze part of a balance, forced transfer, wallet recovery, and pause. Each shows a summary before you sign. Forced
            transfers, burns and recovery also ask you to type the wallet address again. The reason you give is kept only in your browser, next to the transaction in the log.
          </p>
        </Section>

        <Section id="checker" title="The transfer checker">
          <p>
            The checker reads every value the contracts look at and explains each check with a suggested fix. It then simulates the real transfer on the network; that result is
            the final answer. If the two disagree, it says so and shows the simulation. Modules IssuerDesk does not know are reported as unknown, never as passed.
          </p>
        </Section>

        <Section id="log" title="The audit log">
          <p>
            The log is built only from contract events on the chain. Stellar RPC keeps events for about seven days, so the log states the ledger from which it is complete. For
            the demo token, a scheduled job saves the events to the repository so its log stays complete from the first deployment.
          </p>
        </Section>

        <Section id="storage" title="Storage time to live">
          <p>
            Contract data on Stellar is rented. When its time to live runs out it is archived and calls fail until it is restored. New testnet contracts live about seven days.
            The overview shows how long each contract has left and lets any wallet extend it.
          </p>
        </Section>

        <Section id="privacy" title="Privacy and keys">
          <p>
            IssuerDesk has no server-side code and stores nothing about you. The issuer key that signs proofs is separate from your wallet, held only in the tab&apos;s memory, and
            leaves it only as a password-encrypted file you download. Testnet keys created in the app are also kept only in memory. Everything sent to the network is public.
          </p>
        </Section>

        <Section id="limits" title="Limits of this software">
          <p>
            Testnet only, unaudited. This is software, not legal advice; using it does not make a token legally compliant. The rules do exactly what their code says; whether
            that matches your obligations is for you and your advisers to decide.
          </p>
        </Section>
      </article>
    </div>
  );
}
