import {
  Account,
  Address,
  Contract,
  Keypair,
  Operation,
  SorobanDataBuilder,
  TransactionBuilder,
  rpc,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";

import { decodeTrustline, trustlineKey, type Trustline } from "./assets.js";
import { fromHex, toHex } from "./bytes.js";
import { ContractCallError, parseContractErrorCode } from "./errors.js";
import type { NetworkConfig } from "./network.js";
import { native } from "./scval.js";
import type { Signer } from "./signer.js";

export type ReadResult<T> = { ok: true; value: T } | { ok: false; code: number | null; message: string };

export interface TxResult {
  hash: string;
  ledger: number;
  returnValue?: xdr.ScVal;
}

export interface EntryTtl {
  exists: boolean;
  liveUntilLedger: number | null;
}

/**
 * Everything the SDK needs from the network. `RpcChain` implements it over
 * Stellar RPC; tests use an in-memory implementation.
 */
export interface ChainClient {
  readonly network: NetworkConfig;
  /** Calls a read-only contract function through simulation and decodes the result. */
  read<T = unknown>(contractId: string, method: string, args?: xdr.ScVal[]): Promise<T>;
  tryRead<T = unknown>(contractId: string, method: string, args?: xdr.ScVal[]): Promise<ReadResult<T>>;
  /** Simulates any operation as `source` and reports success or the contract error. */
  simulate(source: string, op: xdr.Operation): Promise<ReadResult<xdr.ScVal | undefined>>;
  contractExists(contractId: string): Promise<boolean>;
  /** Time-to-live of a contract instance; `liveUntilLedger` below the current ledger means archived. */
  contractInstanceTtl(contractId: string): Promise<EntryTtl>;
  codeExists(wasmHashHex: string): Promise<boolean>;
  /** Returns the WASM hash a contract runs, or null when it is not a WASM contract. */
  contractWasmHash(contractId: string): Promise<string | null>;
  /** Reads a raw persistent storage value of a contract, or null when absent. */
  readPersistentEntry(contractId: string, key: xdr.ScVal): Promise<xdr.ScVal | null>;
  /** Reads a value from a contract's instance storage, or null when absent. */
  readInstanceEntry(contractId: string, key: xdr.ScVal): Promise<xdr.ScVal | null>;
  latestLedger(): Promise<number>;
  /** Latest ledger sequence and its close time in Unix seconds (what contracts see as the timestamp). */
  latestLedgerInfo(): Promise<{ sequence: number; timestamp: number }>;
  submit(signer: Signer, op: xdr.Operation): Promise<TxResult>;
}

/** A source account for read-only simulations; it need not be funded. */
const SIMULATION_SOURCE = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

const BASE_FEE = "10000";

export class RpcChain implements ChainClient {
  readonly server: rpc.Server;

  constructor(readonly network: NetworkConfig) {
    this.server = new rpc.Server(network.rpcUrl, { allowHttp: network.rpcUrl.startsWith("http://") });
  }

  private buildTx(source: string, op: xdr.Operation, sequence = "0"): Transaction {
    return new TransactionBuilder(new Account(source, sequence), {
      fee: BASE_FEE,
      networkPassphrase: this.network.networkPassphrase,
    })
      .addOperation(op)
      .setTimeout(300)
      .build();
  }

  async simulate(source: string, op: xdr.Operation): Promise<ReadResult<xdr.ScVal | undefined>> {
    const sim = await withRetry(async () => {
      const r = await this.server.simulateTransaction(this.buildTx(source, op));
      // A rate-limited preflight can come back as a simulation error rather than an HTTP error.
      if (rpc.Api.isSimulationError(r) && TRANSIENT.test(r.error)) throw new Error(r.error);
      return r;
    });
    if (rpc.Api.isSimulationError(sim)) {
      return { ok: false, code: parseContractErrorCode(sim.error), message: sim.error };
    }
    return { ok: true, value: sim.result?.retval };
  }

  async tryRead<T>(contractId: string, method: string, args: xdr.ScVal[] = []): Promise<ReadResult<T>> {
    const op = new Contract(contractId).call(method, ...args);
    const res = await this.simulate(SIMULATION_SOURCE, op);
    if (!res.ok) return res;
    return { ok: true, value: (res.value ? native<T>(res.value) : undefined) as T };
  }

  async read<T>(contractId: string, method: string, args: xdr.ScVal[] = []): Promise<T> {
    const res = await this.tryRead<T>(contractId, method, args);
    if (!res.ok) throw new ContractCallError(res.message, `${method} on ${contractId}`);
    return res.value;
  }

  private instanceKey(contractId: string): xdr.LedgerKey {
    return xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: Address.fromString(contractId).toScAddress(),
        key: xdr.ScVal.scvLedgerKeyContractInstance(),
        durability: xdr.ContractDataDurability.persistent,
      }),
    );
  }

  private codeKey(wasmHashHex: string): xdr.LedgerKey {
    return xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: fromHex(wasmHashHex) as never }));
  }

  async entryTtl(key: xdr.LedgerKey): Promise<EntryTtl> {
    const res = await withRetry(() => this.server.getLedgerEntries(key));
    const entry = res.entries[0];
    if (!entry) return { exists: false, liveUntilLedger: null };
    return { exists: true, liveUntilLedger: entry.liveUntilLedgerSeq ?? null };
  }

  contractInstanceTtl(contractId: string): Promise<EntryTtl> {
    return this.entryTtl(this.instanceKey(contractId));
  }

  codeTtl(wasmHashHex: string): Promise<EntryTtl> {
    return this.entryTtl(this.codeKey(wasmHashHex));
  }

  async contractExists(contractId: string): Promise<boolean> {
    return (await this.entryTtl(this.instanceKey(contractId))).exists;
  }

  async codeExists(wasmHashHex: string): Promise<boolean> {
    return (await this.entryTtl(this.codeKey(wasmHashHex))).exists;
  }

  async contractWasmHash(contractId: string): Promise<string | null> {
    const res = await withRetry(() => this.server.getLedgerEntries(this.instanceKey(contractId)));
    const entry = res.entries[0];
    if (!entry) return null;
    const data = entry.val;
    if (data.type !== "contractData") return null;
    const val = data.contractData.val;
    if (val.type !== "scvContractInstance") return null;
    const exec = val.instance.executable;
    if (exec.type !== "contractExecutableWasm") return null;
    return toHex(exec.wasmHash.value as unknown as Uint8Array);
  }

  async readPersistentEntry(contractId: string, key: xdr.ScVal): Promise<xdr.ScVal | null> {
    const ledgerKey = xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: Address.fromString(contractId).toScAddress(),
        key,
        durability: xdr.ContractDataDurability.persistent,
      }),
    );
    const res = await withRetry(() => this.server.getLedgerEntries(ledgerKey));
    const entry = res.entries[0];
    if (!entry || entry.val.type !== "contractData") return null;
    return entry.val.contractData.val;
  }

  async readInstanceEntry(contractId: string, key: xdr.ScVal): Promise<xdr.ScVal | null> {
    const res = await withRetry(() => this.server.getLedgerEntries(this.instanceKey(contractId)));
    const entry = res.entries[0];
    if (!entry || entry.val.type !== "contractData") return null;
    const val = entry.val.contractData.val;
    if (val.type !== "scvContractInstance") return null;
    const want = key.toXDR("base64");
    for (const item of val.instance.storage ?? []) {
      if (item.key.toXDR("base64") === want) return item.val;
    }
    return null;
  }

  async latestLedger(): Promise<number> {
    return (await withRetry(() => this.server.getLatestLedger())).sequence;
  }

  async latestLedgerInfo(): Promise<{ sequence: number; timestamp: number }> {
    const l = await withRetry(() => this.server.getLatestLedger());
    return { sequence: l.sequence, timestamp: Number(l.closeTime) };
  }

  /**
   * Simulates, assembles, signs, submits and waits for one operation. When
   * simulation reports archived entries, a restore transaction is submitted
   * first and the operation is retried.
   */
  async submit(signer: Signer, op: xdr.Operation): Promise<TxResult> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const account = await this.server.getAccount(signer.address);
      const tx = new TransactionBuilder(account, {
        fee: BASE_FEE,
        networkPassphrase: this.network.networkPassphrase,
      })
        .addOperation(op)
        .setTimeout(300)
        .build();
      const sim = await withRetry(() => this.server.simulateTransaction(tx));
      if (rpc.Api.isSimulationError(sim)) throw new ContractCallError(sim.error);
      if (rpc.Api.isSimulationRestore(sim)) {
        await this.restore(signer, sim.restorePreamble);
        continue;
      }
      const assembled = rpc.assembleTransaction(tx, sim).build();
      return this.signAndSend(signer, assembled);
    }
    throw new Error("The operation still needs archived entries restored after one restore attempt.");
  }

  private async restore(
    signer: Signer,
    preamble: { minResourceFee: string; transactionData: SorobanDataBuilder },
  ): Promise<void> {
    const account = await this.server.getAccount(signer.address);
    const fee = (BigInt(BASE_FEE) + BigInt(preamble.minResourceFee)).toString();
    const tx = new TransactionBuilder(account, { fee, networkPassphrase: this.network.networkPassphrase })
      .setSorobanData(preamble.transactionData.build())
      .addOperation(Operation.restoreFootprint({}))
      .setTimeout(300)
      .build();
    await this.signAndSend(signer, tx);
  }

  /** Extends the time-to-live of contract instances and code entries. */
  async extendTtl(signer: Signer, contracts: string[], wasmHashes: string[], ledgers: number): Promise<TxResult> {
    const keys = [...contracts.map((c) => this.instanceKey(c)), ...wasmHashes.map((h) => this.codeKey(h))];
    const account = await this.server.getAccount(signer.address);
    const data = new SorobanDataBuilder().setReadOnly(keys).build();
    const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: this.network.networkPassphrase })
      .setSorobanData(data)
      .addOperation(Operation.extendFootprintTtl({ extendTo: ledgers }))
      .setTimeout(300)
      .build();
    const sim = await withRetry(() => this.server.simulateTransaction(tx));
    if (rpc.Api.isSimulationError(sim)) throw new ContractCallError(sim.error);
    return this.signAndSend(signer, rpc.assembleTransaction(tx, sim).build());
  }

  private async signAndSend(signer: Signer, tx: Transaction): Promise<TxResult> {
    const signedXdr = await signer.signTransaction(tx.toXDR(), {
      networkPassphrase: this.network.networkPassphrase,
      address: signer.address,
    });
    const signed = TransactionBuilder.fromXDR(signedXdr, this.network.networkPassphrase);
    const sent = await this.server.sendTransaction(signed);
    if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
      const detail = sent.errorResult ? String(sent.errorResult.result.type) : sent.status;
      throw new Error(`The network rejected the transaction (${detail}).`);
    }
    const final = await this.server.pollTransaction(sent.hash, {
      attempts: 60,
      sleepStrategy: rpc.BasicSleepStrategy,
    });
    if (final.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return { hash: sent.hash, ledger: final.ledger, returnValue: final.returnValue };
    }
    if (final.status === rpc.Api.GetTransactionStatus.FAILED) {
      const events = final.diagnosticEventsXdr?.map((e) => e.toXDR("base64")).join(" ") ?? "";
      throw new ContractCallError(`Transaction ${sent.hash} failed. ${events}`);
    }
    throw new Error(`Transaction ${sent.hash} was not confirmed in time. It may still succeed; check it before retrying.`);
  }

  /** Whether a classic account exists (is funded). */
  async accountExists(address: string): Promise<boolean> {
    const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(address).xdrAccountId() }));
    const res = await withRetry(() => this.server.getLedgerEntries(key));
    return res.entries.length > 0;
  }

  /** The account's trustline to a classic asset, or null when it has none. */
  async trustline(account: string, code: string, issuer: string): Promise<Trustline | null> {
    const res = await withRetry(() => this.server.getLedgerEntries(trustlineKey(account, code, issuer)));
    const entry = res.entries[0];
    return entry ? decodeTrustline(entry.val) : null;
  }

  /** Signs and submits one classic (non-contract) operation, such as adding a trustline. */
  async submitClassic(signer: Signer, op: xdr.Operation): Promise<TxResult> {
    const account = await this.server.getAccount(signer.address);
    const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: this.network.networkPassphrase })
      .addOperation(op)
      .setTimeout(300)
      .build();
    return this.signAndSend(signer, tx);
  }

  /** Funds a testnet or local account through Friendbot. */
  async fund(address: string): Promise<void> {
    await this.server.fundAddress(address, this.network.friendbotUrl);
  }
}

/** Runs async tasks with a concurrency limit (RPC providers rate-limit bursts). */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return out;
}

const TRANSIENT = /queue full|retry later|too many requests|\b429\b|\b502\b|\b503\b|\b504\b|ECONNRESET|ETIMEDOUT|socket hang up|network error|fetch failed/i;

/**
 * Retries an RPC request that failed for a temporary reason (rate limits,
 * gateway errors, dropped connections) with exponential backoff. Other errors
 * are thrown at once. Public testnet RPC rate-limits bursts of simulations.
 */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 5, baseMs = 500): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      const msg = err instanceof Error ? `${err.message} ${String((err as { response?: { status?: number } }).response?.status ?? "")}` : String(err);
      if (i + 1 >= attempts || !TRANSIENT.test(msg)) throw err;
      await new Promise((r) => setTimeout(r, baseMs * 2 ** i + Math.floor(Math.random() * 200)));
    }
  }
}
