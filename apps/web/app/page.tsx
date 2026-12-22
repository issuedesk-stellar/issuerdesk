"use client";

import { isContractId } from "@issuerdesk/sdk";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Address } from "@/components/address";
import { Button, Card, Field, Input, Notice, TextLink } from "@/components/ui";
import { demoDeployment, network } from "@/lib/config";

export default function Home() {
  const router = useRouter();
  const [id, setId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const open = (e: React.FormEvent) => {
    e.preventDefault();
    const v = id.trim();
    if (!isContractId(v)) {
      setError("Enter a token contract address: it starts with C and has 56 characters.");
      return;
    }
    router.push(`/token/${v}`);
  };

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold sm:text-3xl">Run a regulated token on Stellar, and see why a transfer would be refused.</h1>
        <p className="max-w-3xl text-slate-700">
          IssuerDesk deploys and manages SEP-57 (T-REX) tokens built on OpenZeppelin stellar-contracts v0.8.0: identities and signed proofs, rule modules, freezes, recovery and
          an audit log read from the chain. Before a transfer is signed, it explains every rule it must pass and confirms the answer by simulating it on the network.
        </p>
        <Notice tone="warn">
          {network.name === "testnet" ? "Testnet" : "Local network"}, unaudited. This is software, not legal advice; using it does not make a token legally compliant.
        </Notice>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        {demoDeployment ? (
          <Card title="Look at the demo token">
            <p className="mb-3 text-sm text-slate-700">
              {demoDeployment.token.name} ({demoDeployment.token.symbol}) was deployed on {network.name} by the project&apos;s deploy script, with all seven rule modules and three
              made-up demo investors. No wallet needed to look around.
            </p>
            <p className="mb-3">
              <Address value={demoDeployment.token.address} />
            </p>
            <Button onClick={() => router.push(`/token/${demoDeployment!.token.address}`)} data-testid="open-demo">
              Open the demo token
            </Button>
          </Card>
        ) : (
          <Card title="Demo token">
            <p className="text-sm text-slate-700">No demo token is recorded for this network. Run scripts/deploy-testnet.sh to create one.</p>
          </Card>
        )}

        <Card title="Open a token">
          <form onSubmit={open} className="space-y-3" noValidate>
            <Field htmlFor="token-id" label="Token contract address" error={error} hint="IssuerDesk finds the compliance, identity and rule contracts from the token.">
              <Input
                id="token-id"
                value={id}
                onChange={(e) => {
                  setId(e.target.value);
                  setError(null);
                }}
                placeholder="C..."
                className="mono"
                spellCheck={false}
                autoComplete="off"
              />
            </Field>
            <Button type="submit">Open</Button>
          </form>
        </Card>

        <Card title="Deploy a new token">
          <p className="mb-3 text-sm text-slate-700">
            The wizard lists every transaction before you sign, shows progress, and can resume after a refresh or a failed transaction without deploying anything twice.
          </p>
          <Button variant="secondary" onClick={() => router.push("/deploy")}>
            Start the deployment wizard
          </Button>
        </Card>

        <Card title="New to regulated tokens?">
          <p className="text-sm text-slate-700">
            Read <TextLink href="/docs">how it works</TextLink>: identities, proofs, the identity registry, compliance modules, and what happens when you send a transfer.
          </p>
        </Card>
      </div>
    </div>
  );
}
