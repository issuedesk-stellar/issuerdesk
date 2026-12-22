import { fromHex, randomBytes, toHex } from "./bytes.js";
import { issuerKeyFromSeed, type IssuerKey } from "./claims.js";

/**
 * Issuer key files. The key is encrypted with a password (PBKDF2-SHA256,
 * 310 000 iterations, AES-256-GCM) before it leaves memory. IssuerDesk never
 * sends the key to a server and never puts it in browser storage.
 */
export interface IssuerKeyFile {
  type: "issuerdesk-issuer-key";
  version: 1;
  network: string;
  publicKey: string;
  kdf: { name: "PBKDF2"; hash: "SHA-256"; iterations: number; salt: string };
  cipher: { name: "AES-GCM"; iv: string; ciphertext: string };
}

const ITERATIONS = 310_000;

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const subtle = globalThis.crypto.subtle;
  const base = await subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptIssuerKey(key: IssuerKey, password: string, network: string): Promise<IssuerKeyFile> {
  if (password.length < 8) throw new Error("Use a password of at least 8 characters.");
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const aes = await deriveKey(password, salt, ITERATIONS);
  const ciphertext = new Uint8Array(
    await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, aes, key.seed as BufferSource),
  );
  return {
    type: "issuerdesk-issuer-key",
    version: 1,
    network,
    publicKey: toHex(key.publicKey),
    kdf: { name: "PBKDF2", hash: "SHA-256", iterations: ITERATIONS, salt: toHex(salt) },
    cipher: { name: "AES-GCM", iv: toHex(iv), ciphertext: toHex(ciphertext) },
  };
}

export async function decryptIssuerKey(file: IssuerKeyFile, password: string): Promise<IssuerKey> {
  if (file.type !== "issuerdesk-issuer-key" || file.version !== 1) throw new Error("Not an IssuerDesk issuer key file.");
  const aes = await deriveKey(password, fromHex(file.kdf.salt), file.kdf.iterations);
  let seed: Uint8Array;
  try {
    seed = new Uint8Array(
      await globalThis.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: fromHex(file.cipher.iv) as BufferSource },
        aes,
        fromHex(file.cipher.ciphertext) as BufferSource,
      ),
    );
  } catch {
    throw new Error("Wrong password, or the key file is damaged.");
  }
  const key = issuerKeyFromSeed(seed);
  if (toHex(key.publicKey) !== file.publicKey) throw new Error("The key file does not match its public key.");
  return key;
}
