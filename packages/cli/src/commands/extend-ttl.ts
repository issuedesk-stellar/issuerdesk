import { LEDGERS_PER_DAY, RpcChain, discoverToken, keypairSigner, networkByName, shortAddress } from "@issuerdesk/sdk";
import { Keypair } from "@stellar/stellar-sdk";

import { openKeyStore } from "../keys.js";
import { log, repoRoot } from "../output.js";

/**
 * Extends the time to live of every contract a token links to (instances and
 * code), plus any extra contracts given. Anyone can pay for an extension; no
 * role is needed. The secret comes from ISSUERDESK_SECRET or the local key store.
 */
export async function extendTtl(opts: { network: string; token: string; days: number; extra: string[]; fundPayer?: boolean }): Promise<void> {
  const network = networkByName(opts.network);
  const chain = new RpcChain(network);
  const secret = process.env.ISSUERDESK_SECRET;
  let payer: Keypair;
  if (opts.fundPayer) {
    // A throwaway key funded by Friendbot (testnet and local only), so a
    // scheduled job needs no stored secret.
    payer = Keypair.random();
    await chain.fund(payer.publicKey());
    log(`Paying with a new Friendbot-funded key ${shortAddress(payer.publicKey())}`);
  } else {
    payer = secret ? Keypair.fromSecret(secret) : openKeyStore(repoRoot(), network.name).get("deployer");
  }
  const d = await discoverToken(chain, opts.token);
  if (!d.token) throw new Error(`No regulated token found at ${opts.token}.`);
  const contracts = [...new Set([...d.contracts.filter((c) => c.exists).map((c) => c.address), ...opts.extra])];
  const hashes = new Set(d.contracts.map((c) => c.wasmHash).filter((h): h is string => h !== null));
  for (const c of opts.extra) {
    const h = await chain.contractWasmHash(c);
    if (h) hashes.add(h);
  }
  const ledgers = Math.round(opts.days * LEDGERS_PER_DAY);
  log(`Extending ${contracts.length} contracts and ${hashes.size} code entries to ${opts.days} days (${ledgers} ledgers)`);
  for (const c of contracts) log(`  ${shortAddress(c)}`);
  // Rent grows with entry size and duration; code entries are large, so they go in small batches.
  const signer = keypairSigner(payer);
  for (const [cs, hs] of ttlBatches(contracts, [...hashes])) {
    const tx = await chain.extendTtl(signer, cs, hs, ledgers);
    log(`  extended ${cs.length ? `${cs.length} contracts` : `${hs.length} code entries`}: ${tx.hash}`);
  }
  log("Done.");
}

/**
 * Splits an extension into transactions: contract instances 20 at a time,
 * code entries 2 at a time. Extending many large code entries in one
 * transaction asks for a resource fee above the uint32 limit (D-014).
 */
export function ttlBatches(contracts: string[], codes: string[]): [string[], string[]][] {
  const batches: [string[], string[]][] = [];
  for (let i = 0; i < contracts.length; i += 20) batches.push([contracts.slice(i, i + 20), []]);
  for (let i = 0; i < codes.length; i += 2) batches.push([[], codes.slice(i, i + 2)]);
  return batches;
}
