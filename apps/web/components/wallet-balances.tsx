"use client";

import { formatAmount, changeTrustOp, sc, usdcFor, type TxResult } from "@issuerdesk/sdk";
import { Asset } from "@stellar/stellar-sdk";
import { useState } from "react";

import { chain, network } from "@/lib/config";
import { explainError } from "@/lib/tx";
import { useAsync } from "@/lib/use-async";
import { useWallet } from "@/lib/wallet";

import { TxLink } from "./address";
import { Button, Spinner } from "./ui";

/** XLM and USDC balances of the connected wallet, with a button to add the USDC trustline. */
export function WalletBalances() {
  const { address, signer } = useWallet();
  const usdc = usdcFor(network);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<TxResult | null>(null);

  const state = useAsync(async () => {
    if (!address || !address.startsWith("G")) return null;
    if (!(await chain().accountExists(address))) return { exists: false as const };
    const xlmContract = Asset.native().contractId(network.networkPassphrase);
    const xlm = BigInt(await chain().read<bigint>(xlmContract, "balance", [sc.address(address)]));
    const line = usdc ? await chain().trustline(address, usdc.code, usdc.issuer) : null;
    return { exists: true as const, xlm, line };
  }, [address, added]);

  if (!address || !address.startsWith("G")) return null;
  if (!state.data) return state.status === "error" ? <p className="text-xs text-red-700">Could not read balances: {state.error.message}</p> : <Spinner small />;
  const s = state.data;
  if (!s.exists) return <p className="text-xs text-amber-800">This account is not funded yet. It needs XLM for fees before it can sign anything.</p>;

  const addUsdc = async () => {
    if (!signer || !usdc) return;
    setBusy(true);
    setError(null);
    try {
      setAdded(await chain().submitClassic(signer, changeTrustOp(usdc.code, usdc.issuer)));
    } catch (e) {
      setError(explainError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1 rounded-md bg-slate-50 p-2 text-xs" data-testid="wallet-balances">
      <p>
        XLM: <strong>{formatAmount(s.xlm, 7)}</strong> (pays network fees)
      </p>
      {usdc && (
        <div>
          {s.line ? (
            <p>
              USDC: <strong>{formatAmount(s.line.balance, 7)}</strong>
              {!s.line.authorized && " (trustline not authorized by the issuer)"}
            </p>
          ) : (
            <div className="space-y-1">
              <p>USDC: no trustline. A Stellar account must add a trustline before it can hold testnet USDC. It costs 0.5 XLM of reserve.</p>
              <Button variant="secondary" onClick={() => void addUsdc()} busy={busy} disabled={!signer} data-testid="add-usdc">
                Add USDC
              </Button>
            </div>
          )}
          {added && (
            <p>
              Trustline added: <TxLink hash={added.hash} />
            </p>
          )}
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
