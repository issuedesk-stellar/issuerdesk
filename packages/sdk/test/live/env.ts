import { Keypair } from "@stellar/stellar-sdk";

import { RpcChain } from "../../src/chain.js";
import { networkByName } from "../../src/network.js";
import { keypairSigner } from "../../src/signer.js";

export const network = networkByName(process.env.ISSUERDESK_NETWORK ?? "local");
export const chain = new RpcChain(network);

export async function fundedSigner() {
  const kp = Keypair.random();
  for (let attempt = 0; ; attempt++) {
    try {
      await chain.fund(kp.publicKey());
      break;
    } catch (err) {
      if (attempt >= 20) throw err;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  return { keypair: kp, signer: keypairSigner(kp) };
}
