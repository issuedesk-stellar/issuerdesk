"use client";

import {
  checkTransfer,
  formatAmount,
  isWalletAddress,
  parseAmount,
  readRegistration,
  registryCalls,
  sc,
  tokenCalls,
  type Action,
  type Call,
  type TxResult,
} from "@issuerdesk/sdk";
import { useEffect, useId, useState, type ReactNode } from "react";

import { Address } from "@/components/address";
import { useConfirm, type Precheck } from "@/components/confirm";
import { RoleNeeded, useAllowed } from "@/components/roles";
import { Badge, Button, Card, Field, Input, Notice, Spinner } from "@/components/ui";
import { chain } from "@/lib/config";
import { addJournal } from "@/lib/journal";
import { useToken } from "@/lib/token";
import { simulateCall, submitCall } from "@/lib/tx";
import { useWallet } from "@/lib/wallet";

/** Live status of a wallet for this token: balance, freezes, registration. */
function WalletStatus({ wallet, testid }: { wallet: string; testid: string }) {
  const { discovery } = useToken();
  const d = discovery.data!;
  const t = d.token!;
  const [s, setS] = useState<{ wallet: string; balance: bigint; frozen: boolean; frozenTokens: bigint; registered: boolean } | { wallet: string; error: string } | null>(null);
  useEffect(() => {
    if (!isWalletAddress(wallet)) return;
    let live = true;
    const a = [sc.address(wallet)];
    Promise.all([
      chain().read<bigint>(t.address, "balance", a),
      chain().read<boolean>(t.address, "is_frozen", a),
      chain().read<bigint>(t.address, "get_frozen_tokens", a),
      d.identityRegistry ? readRegistration(chain(), d.identityRegistry, wallet) : Promise.resolve(null),
    ]).then(
      ([balance, frozen, frozenTokens, reg]) => live && setS({ wallet, balance: BigInt(balance), frozen, frozenTokens: BigInt(frozenTokens), registered: !!reg }),
      (e: unknown) => live && setS({ wallet, error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, [wallet, t.address, d.identityRegistry, d]);
  if (!isWalletAddress(wallet)) return null;
  if (!s || s.wallet !== wallet) return <Spinner small />;
  if ("error" in s) return <p className="text-xs text-red-700">{s.error}</p>;
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-700" data-testid={testid}>
      Balance {formatAmount(s.balance, t.decimals)} {t.symbol}
      {s.frozenTokens > 0n && <Badge tone="amber">{formatAmount(s.frozenTokens, t.decimals)} frozen</Badge>}
      {s.frozen && <Badge tone="red">wallet frozen</Badge>}
      <Badge tone={s.registered ? "green" : "slate"}>{s.registered ? "registered" : "not registered"}</Badge>
    </p>
  );
}

function WalletField({ label, value, onChange, testid }: { label: string; value: string; onChange: (v: string) => void; testid: string }) {
  const id = useId();
  const bad = value.trim() !== "" && !isWalletAddress(value.trim());
  return (
    <div className="space-y-1">
      <Field htmlFor={id} label={label} error={bad ? "Enter a G... or C... address." : null}>
        <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} className="mono" spellCheck={false} autoComplete="off" placeholder="G..." data-testid={testid} />
      </Field>
      <WalletStatus wallet={value.trim()} testid={`${testid}-status`} />
    </div>
  );
}

function AmountField({ value, onChange, testid, label }: { value: string; onChange: (v: string) => void; testid: string; label?: string }) {
  const id = useId();
  const { discovery } = useToken();
  const t = discovery.data!.token!;
  let err: string | null = null;
  if (value.trim()) {
    try {
      if (parseAmount(value, t.decimals) <= 0n) err = "Enter an amount above zero.";
    } catch (e) {
      err = e instanceof Error ? e.message : "Enter an amount.";
    }
  }
  return (
    <Field htmlFor={id} label={label ?? `Amount (${t.symbol})`} error={err}>
      <Input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className="sm:w-48" data-testid={testid} />
    </Field>
  );
}

function amountOrNull(text: string, decimals: number): bigint | null {
  try {
    const v = parseAmount(text, decimals);
    return v > 0n ? v : null;
  } catch {
    return null;
  }
}

/** One operation card: role line, inputs, and the button (disabled without the role). */
function OpCard({ title, action, description, children, button }: { title: string; action: Action; description: ReactNode; children: ReactNode; button?: { label: string; disabled: boolean; onClick: () => void; testid: string } }) {
  const perm = useAllowed(action);
  return (
    <Card title={title}>
      <div className="space-y-3">
        <p className="text-sm text-slate-700">{description}</p>
        <RoleNeeded action={action} />
        {children}
        {button && (
          <Button onClick={button.onClick} disabled={button.disabled || !perm.ok} title={perm.reason ?? undefined} data-testid={button.testid}>
            {button.label}
          </Button>
        )}
        {!perm.ok && !perm.loading && <p className="text-xs text-slate-600">{perm.reason}</p>}
      </div>
    </Card>
  );
}

export default function OperationsPage() {
  const { discovery, refresh } = useToken();
  const d = discovery.data!;
  const t = d.token!;
  const { address } = useWallet();
  const confirm = useConfirm();
  const fmt = (v: bigint) => `${formatAmount(v, t.decimals)} ${t.symbol}`;

  const [send, setSend] = useState({ to: "", amount: "" });
  const [mint, setMint] = useState({ to: "", amount: "" });
  const [burn, setBurn] = useState({ wallet: "", amount: "" });
  const [freeze, setFreeze] = useState({ wallet: "" });
  const [partial, setPartial] = useState({ wallet: "", amount: "" });
  const [forced, setForced] = useState({ from: "", to: "", amount: "" });
  const [recover, setRecover] = useState({ from: "", to: "" });

  const done = (action: string) => (results: TxResult[], reason: string) => {
    for (const r of results) addJournal({ txHash: r.hash, token: t.address, action, reason, at: new Date().toISOString() });
    refresh();
  };
  const sim = (call: (operator: string) => Call) => async (operator: string): Promise<Precheck> => simulateCall(operator, call(operator));

  /** Transfers and mints: explain a refusal with the checker, not only the error code. */
  const checked = (operation: "transfer" | "mint", to: string, amount: bigint, from?: string) => async (operator: string): Promise<Precheck> => {
    const r = await checkTransfer(chain(), { operation, token: t.address, to, amount, ...(from ? { from } : {}), ...(operation === "mint" ? { operator } : {}) }, d);
    if (r.allowed) return { ok: true, message: "it would succeed." };
    const p = r.report.prediction;
    const detail =
      p.result === "fail" && r.agreement === "agree" ? (
        <span className="mt-1 block">
          {p.check.label}: {p.check.detail} {p.check.fix ? `Fix: ${p.check.fix}` : ""}
        </span>
      ) : null;
    return { ok: false, message: r.simulation.message, ...(detail ? { detail } : {}) };
  };

  const paused = t.paused;
  const reasonNote = "The reason is kept only in this browser, next to the transaction in the log.";

  return (
    <div className="space-y-5">
      {confirm.node}
      <Notice>
        Every operation is simulated with your wallet before you can sign, and sends one contract call per transaction. Burn, forced transfer and recovery ask you to type
        the wallet address again. {reasonNote}
      </Notice>
      {paused && <Notice tone="warn">The token is paused. Transfers and mints are refused until it is unpaused; forced transfers, burns and recovery still work.</Notice>}

      <div className="grid gap-5 lg:grid-cols-2">
        <OpCard
          title="Send tokens"
          action="transfer"
          description="A normal transfer from your connected wallet. All identity checks and rules apply."
          button={{
            label: "Review transfer",
            testid: "op-send",
            disabled: !address || !isWalletAddress(send.to.trim()) || amountOrNull(send.amount, t.decimals) === null,
            onClick: () => {
            const amount = amountOrNull(send.amount, t.decimals)!;
            const to = send.to.trim();
            confirm.open({
              title: "Send tokens",
              summary: (
                <p>
                  Send {fmt(amount)} from your wallet to <Address value={to} />.
                </p>
              ),
              requirement: <RoleNeeded action="transfer" />,
              precheck: (op) => checked("transfer", to, amount, op)(op),
              run: (s) => submitCall(s, tokenCalls.transfer(t.address, s.address, to, amount)),
              onDone: done("transfer"),
            });
          },
          }}
        >
          <WalletField label="To" value={send.to} onChange={(to) => setSend({ ...send, to })} testid="send-to" />
          <AmountField value={send.amount} onChange={(amount) => setSend({ ...send, amount })} testid="send-amount" />
        </OpCard>

        <OpCard
          title="Mint"
          action="mint"
          description="Creates new tokens in a registered, verified wallet. Rules on mints apply (country, supply limit, maximum balance, lock-up)."
          button={{
            label: "Review mint",
            testid: "op-mint",
            disabled: !isWalletAddress(mint.to.trim()) || amountOrNull(mint.amount, t.decimals) === null,
            onClick: () => {
            const amount = amountOrNull(mint.amount, t.decimals)!;
            const to = mint.to.trim();
            confirm.open({
              title: "Mint tokens",
              summary: (
                <p>
                  Mint {fmt(amount)} to <Address value={to} />. Total supply goes from {fmt(t.totalSupply)} to {fmt(t.totalSupply + amount)}.
                </p>
              ),
              requirement: <RoleNeeded action="mint" />,
              askReason: true,
              precheck: checked("mint", to, amount),
              run: (s) => submitCall(s, tokenCalls.mint(t.address, to, amount, s.address)),
              onDone: done("mint"),
            });
          },
          }}
        >
          <WalletField label="To" value={mint.to} onChange={(to) => setMint({ ...mint, to })} testid="mint-to" />
          <AmountField value={mint.amount} onChange={(amount) => setMint({ ...mint, amount })} testid="mint-amount" />
        </OpCard>

        <OpCard
          title="Burn"
          action="burn"
          description="Destroys tokens held by a wallet, without its signature. Frozen tokens are unfrozen first if needed."
          button={{
            label: "Review burn",
            testid: "op-burn",
            disabled: !isWalletAddress(burn.wallet.trim()) || amountOrNull(burn.amount, t.decimals) === null,
            onClick: () => {
            const amount = amountOrNull(burn.amount, t.decimals)!;
            const wallet = burn.wallet.trim();
            confirm.open({
              title: "Burn tokens",
              danger: true,
              summary: (
                <p>
                  Destroy {fmt(amount)} held by <Address value={wallet} />. This cannot be undone.
                </p>
              ),
              requirement: <RoleNeeded action="burn" />,
              typeToConfirm: { value: wallet, label: "Type the wallet address again" },
              askReason: true,
              precheck: sim((op) => tokenCalls.burn(t.address, wallet, amount, op)),
              run: (s) => submitCall(s, tokenCalls.burn(t.address, wallet, amount, s.address)),
              onDone: done("burn"),
            });
          },
          }}
        >
          <WalletField label="Wallet" value={burn.wallet} onChange={(wallet) => setBurn({ ...burn, wallet })} testid="burn-wallet" />
          <AmountField value={burn.amount} onChange={(amount) => setBurn({ ...burn, amount })} testid="burn-amount" />
        </OpCard>

        <OpCard
          title="Freeze or unfreeze a wallet"
          action="freeze"
          description="A frozen wallet can neither send nor receive. Its balance stays where it is."
          button={{
            label: "Review",
            testid: "op-freeze",
            disabled: !isWalletAddress(freeze.wallet.trim()),
            onClick: async () => {
            const wallet = freeze.wallet.trim();
            const isFrozen = await chain().read<boolean>(t.address, "is_frozen", [sc.address(wallet)]);
            confirm.open({
              title: isFrozen ? "Unfreeze wallet" : "Freeze wallet",
              summary: (
                <p>
                  {isFrozen ? "Unfreeze" : "Freeze"} <Address value={wallet} />. {isFrozen ? "It can send and receive again." : "It will not be able to send or receive."}
                </p>
              ),
              requirement: <RoleNeeded action="freeze" />,
              askReason: true,
              precheck: sim((op) => tokenCalls.setAddressFrozen(t.address, wallet, !isFrozen, op)),
              run: (s) => submitCall(s, tokenCalls.setAddressFrozen(t.address, wallet, !isFrozen, s.address)),
              onDone: done(isFrozen ? "unfreeze" : "freeze"),
            });
          },
          }}
        >
          <WalletField label="Wallet" value={freeze.wallet} onChange={(wallet) => setFreeze({ wallet })} testid="freeze-wallet" />
        </OpCard>

        <OpCard
          title="Freeze part of a balance"
          action="partial_freeze"
          description="Frozen tokens stay in the wallet but cannot be sent. The rest of the balance moves normally."
        >
          <WalletField label="Wallet" value={partial.wallet} onChange={(wallet) => setPartial({ ...partial, wallet })} testid="partial-wallet" />
          <AmountField value={partial.amount} onChange={(amount) => setPartial({ ...partial, amount })} testid="partial-amount" />
          <div className="flex flex-wrap gap-2">
            {(["freeze", "unfreeze"] as const).map((kind) => (
              <PartialButton key={kind} kind={kind} state={partial} onOpen={(amount, wallet) =>
                confirm.open({
                  title: kind === "freeze" ? "Freeze tokens" : "Unfreeze tokens",
                  summary: (
                    <p>
                      {kind === "freeze" ? "Freeze" : "Unfreeze"} {fmt(amount)} of <Address value={wallet} />.
                    </p>
                  ),
                  requirement: <RoleNeeded action="partial_freeze" />,
                  askReason: true,
                  precheck: sim((op) => (kind === "freeze" ? tokenCalls.freezePartial(t.address, wallet, amount, op) : tokenCalls.unfreezePartial(t.address, wallet, amount, op))),
                  run: (s) => submitCall(s, kind === "freeze" ? tokenCalls.freezePartial(t.address, wallet, amount, s.address) : tokenCalls.unfreezePartial(t.address, wallet, amount, s.address)),
                  onDone: done(kind === "freeze" ? "freeze_partial" : "unfreeze_partial"),
                })
              } />
            ))}
          </div>
        </OpCard>

        <OpCard
          title="Forced transfer"
          action="forced_transfer"
          description="Moves tokens without the sender's signature, for example on a court order. Skips pause and freeze; the recipient must still be verified."
          button={{
            label: "Review forced transfer",
            testid: "op-forced",
            disabled: !isWalletAddress(forced.from.trim()) || !isWalletAddress(forced.to.trim()) || amountOrNull(forced.amount, t.decimals) === null,
            onClick: () => {
            const amount = amountOrNull(forced.amount, t.decimals)!;
            const from = forced.from.trim();
            const to = forced.to.trim();
            confirm.open({
              title: "Forced transfer",
              danger: true,
              summary: (
                <p>
                  Move {fmt(amount)} from <Address value={from} /> to <Address value={to} /> without the sender&apos;s signature.
                </p>
              ),
              requirement: <RoleNeeded action="forced_transfer" />,
              typeToConfirm: { value: from, label: "Type the sending wallet's address again" },
              askReason: true,
              precheck: sim((op) => tokenCalls.forcedTransfer(t.address, from, to, amount, op)),
              run: (s) => submitCall(s, tokenCalls.forcedTransfer(t.address, from, to, amount, s.address)),
              onDone: done("forced_transfer"),
            });
          },
          }}
        >
          <WalletField label="From" value={forced.from} onChange={(from) => setForced({ ...forced, from })} testid="forced-from" />
          <WalletField label="To" value={forced.to} onChange={(to) => setForced({ ...forced, to })} testid="forced-to" />
          <AmountField value={forced.amount} onChange={(amount) => setForced({ ...forced, amount })} testid="forced-amount" />
        </OpCard>

        <RecoveryCard state={recover} setState={setRecover} openConfirm={confirm.open} onDone={done("recovery")} />

        <PauseCard openConfirm={confirm.open} onDone={done} />
      </div>
    </div>
  );
}

function PartialButton({ kind, state, onOpen }: { kind: "freeze" | "unfreeze"; state: { wallet: string; amount: string }; onOpen: (amount: bigint, wallet: string) => void }) {
  const { discovery } = useToken();
  const t = discovery.data!.token!;
  const perm = useAllowed("partial_freeze");
  const amount = amountOrNull(state.amount, t.decimals);
  const wallet = state.wallet.trim();
  return (
    <Button variant={kind === "freeze" ? "primary" : "secondary"} disabled={!perm.ok || !amount || !isWalletAddress(wallet)} onClick={() => onOpen(amount!, wallet)} data-testid={`partial-${kind}`}>
      {kind === "freeze" ? "Freeze amount" : "Unfreeze amount"}
    </Button>
  );
}

type Open = ReturnType<typeof useConfirm>["open"];

function RecoveryCard({ state, setState, openConfirm, onDone }: { state: { from: string; to: string }; setState: (s: { from: string; to: string }) => void; openConfirm: Open; onDone: (r: TxResult[], reason: string) => void }) {
  const { discovery } = useToken();
  const d = discovery.data!;
  const t = d.token!;
  const identityPerm = useAllowed("recover_identity");
  const balancePerm = useAllowed("recover");
  const from = state.from.trim();
  const to = state.to.trim();
  const valid = isWalletAddress(from) && isWalletAddress(to) && from !== to;
  return (
    <Card title="Recover a lost wallet">
      <div className="space-y-3">
        <p className="text-sm text-slate-700">
          Moves an investor&apos;s identity to a new wallet, then moves the whole balance (and any freeze) there. Two transactions; if the first already happened it is skipped.
        </p>
        <div className="space-y-1">
          <RoleNeeded action="recover_identity" />
          <RoleNeeded action="recover" />
        </div>
        <WalletField label="Lost wallet" value={state.from} onChange={(v) => setState({ ...state, from: v })} testid="recover-from" />
        <WalletField label="New wallet (not registered yet)" value={state.to} onChange={(v) => setState({ ...state, to: v })} testid="recover-to" />
        {from && to && from === to && <p className="text-xs text-red-700">The new wallet must be different.</p>}
        <Button
          variant="danger"
          disabled={!valid || !identityPerm.ok || !balancePerm.ok}
          data-testid="op-recover"
          onClick={() =>
            openConfirm({
              title: "Recover a lost wallet",
              danger: true,
              summary: (
                <>
                  <p>
                    1. Move the identity of <Address value={from} /> to <Address value={to} /> in the identity registry.
                  </p>
                  <p>2. Move the lost wallet&apos;s whole balance to the new wallet. If the old wallet was frozen, the new one is frozen too.</p>
                </>
              ),
              requirement: (
                <div className="space-y-1">
                  <RoleNeeded action="recover_identity" />
                  <RoleNeeded action="recover" />
                </div>
              ),
              typeToConfirm: { value: from, label: "Type the lost wallet's address again" },
              askReason: true,
              precheck: async (op) => {
                const target = await chain().tryRead<string | null>(d.identityRegistry!, "get_recovered_to", [sc.address(from)]);
                if (target.ok && target.value === to) return simulateCall(op, tokenCalls.recoverBalance(t.address, from, to, op));
                if (target.ok && target.value && target.value !== to) return { ok: false, message: `This wallet was already recovered to ${target.value}.` };
                return simulateCall(op, registryCalls.recoverIdentity(d.identityRegistry!, from, to, op));
              },
              run: async (s) => {
                const out: TxResult[] = [];
                const target = await chain().tryRead<string | null>(d.identityRegistry!, "get_recovered_to", [sc.address(from)]);
                if (!(target.ok && target.value === to)) out.push(await submitCall(s, registryCalls.recoverIdentity(d.identityRegistry!, from, to, s.address)));
                out.push(await submitCall(s, tokenCalls.recoverBalance(t.address, from, to, s.address)));
                return out;
              },
              onDone,
            })
          }
        >
          Review recovery
        </Button>
        {(!identityPerm.ok || !balancePerm.ok) && <p className="text-xs text-slate-600">{identityPerm.reason ?? balancePerm.reason}</p>}
      </div>
    </Card>
  );
}

function PauseCard({ openConfirm, onDone }: { openConfirm: Open; onDone: (action: string) => (r: TxResult[], reason: string) => void }) {
  const { discovery } = useToken();
  const t = discovery.data!.token!;
  const perm = useAllowed("pause");
  const paused = t.paused;
  return (
    <Card title={paused ? "Unpause the token" : "Pause the token"}>
      <div className="space-y-3">
        <p className="text-sm text-slate-700">
          {paused ? "The token is paused: transfers and mints are refused." : "Pausing stops all transfers and mints until you unpause. Burns, forced transfers and recovery still work."}
        </p>
        <RoleNeeded action="pause" />
        <Button
          variant={paused ? "primary" : "danger"}
          disabled={!perm.ok}
          data-testid="op-pause"
          onClick={() =>
            openConfirm({
              title: paused ? "Unpause the token" : "Pause the token",
              danger: !paused,
              summary: <p>{paused ? "Transfers and mints will work again." : "All transfers and mints will be refused until you unpause."}</p>,
              requirement: <RoleNeeded action="pause" />,
              askReason: true,
              precheck: (op) => simulateCall(op, paused ? tokenCalls.unpause(t.address, op) : tokenCalls.pause(t.address, op)),
              run: (s) => submitCall(s, paused ? tokenCalls.unpause(t.address, s.address) : tokenCalls.pause(t.address, s.address)),
              onDone: onDone(paused ? "unpause" : "pause"),
            })
          }
        >
          {paused ? "Review unpause" : "Review pause"}
        </Button>
        {!perm.ok && !perm.loading && <p className="text-xs text-slate-600">{perm.reason}</p>}
      </div>
    </Card>
  );
}
