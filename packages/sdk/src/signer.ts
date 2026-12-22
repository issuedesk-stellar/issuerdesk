import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";

/**
 * Something that can sign transactions for one address: a browser wallet
 * through Stellar Wallets Kit, or a local key for scripts and tests.
 */
export interface Signer {
  readonly address: string;
  signTransaction(txXdr: string, opts: { networkPassphrase: string; address?: string }): Promise<string>;
}

export function keypairSigner(keypair: Keypair): Signer {
  return {
    address: keypair.publicKey(),
    async signTransaction(txXdr, { networkPassphrase }) {
      const tx = TransactionBuilder.fromXDR(txXdr, networkPassphrase);
      tx.sign(keypair);
      return tx.toXDR();
    },
  };
}
