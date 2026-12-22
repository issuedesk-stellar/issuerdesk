import { Address, StrKey, hash, xdr } from "@stellar/stellar-sdk";

/**
 * The address a contract will get when `deployer` deploys it with `salt`.
 * Deployment is deterministic, so a resumed deployment can find contracts it
 * created before it stopped, and can never create the same one twice.
 */
export function contractIdFor(networkPassphrase: string, deployer: string, salt: Uint8Array): string {
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(networkPassphrase) as never,
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({
          address: Address.fromString(deployer).toScAddress(),
          salt: salt as never,
        }),
      ),
    }),
  );
  return StrKey.encodeContract(hash(preimage.toXDR()));
}

/** A 32-byte salt that is unique per deployment and per step. */
export function saltFor(deploymentId: string, key: string): Uint8Array {
  return hash(`issuerdesk/v1/${deploymentId}/${key}`);
}
