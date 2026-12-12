// W3C VC Data Integrity, cryptosuite ecdsa-jcs-2019 (P-256 + SHA-256 + JCS).
//   hashData   = SHA-256(JCS(proof configuration)) || SHA-256(JCS(credential without proof))
//   proofValue = "z" + base58btc(ECDSA-P256-SHA256(hashData))   (64-byte r||s signature)
import { base58btcDecode, base58btcEncode } from "./base58";
import { type Bytes, concatBytes, sha256, utf8 } from "./bytes";
import { canonicalize } from "./jcs";

export const CRYPTOSUITE = "ecdsa-jcs-2019";

export interface DataIntegrityProof {
  type: "DataIntegrityProof";
  cryptosuite: typeof CRYPTOSUITE;
  created: string;
  verificationMethod: string;
  proofPurpose: "assertionMethod";
  "@context"?: unknown;
  proofValue: string;
}

type JsonObject = Record<string, unknown>;

async function hashData(unsecured: JsonObject, proofConfig: JsonObject): Promise<Bytes> {
  const proofConfigHash = await sha256(utf8(canonicalize(proofConfig)));
  const documentHash = await sha256(utf8(canonicalize(unsecured)));
  return concatBytes(proofConfigHash, documentHash);
}

function sameJson(a: unknown, b: unknown): boolean {
  return canonicalize(a ?? null) === canonicalize(b ?? null);
}

/** Adds an ecdsa-jcs-2019 proof to a credential. `sign` returns the raw 64-byte signature. */
export async function addEcdsaJcsProof<T extends object>(
  document: T,
  options: { verificationMethod: string; created?: string; sign: (data: Bytes) => Promise<Uint8Array> },
): Promise<T & { proof: DataIntegrityProof }> {
  const unsecured: JsonObject = { ...(document as JsonObject) };
  delete unsecured.proof;
  const proofConfig: JsonObject = {
    type: "DataIntegrityProof",
    cryptosuite: CRYPTOSUITE,
    created: options.created ?? new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    verificationMethod: options.verificationMethod,
    proofPurpose: "assertionMethod",
  };
  if (unsecured["@context"] !== undefined) proofConfig["@context"] = unsecured["@context"];
  const signature = await options.sign(await hashData(unsecured, proofConfig));
  if (signature.length !== 64) throw new Error("Nënshkrimi P-256 duhet të ketë 64 bajtë (r||s)");
  const proof = { ...proofConfig, proofValue: "z" + base58btcEncode(signature) } as unknown as DataIntegrityProof;
  return { ...(unsecured as T), proof };
}

/** Signs with a WebCrypto ECDSA P-256 private key (the software stand-in for the HSM). */
export function webCryptoSigner(privateKey: CryptoKey) {
  return async (data: Bytes) => new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, data));
}

/** Checks an ecdsa-jcs-2019 proof against the given public key. Throws on a malformed proof. */
export async function verifyEcdsaJcsProof(secured: JsonObject, publicKey: CryptoKey): Promise<boolean> {
  const { proof, ...unsecured } = secured;
  if (!proof || typeof proof !== "object" || Array.isArray(proof)) throw new Error("Kredenciali nuk ka proof");
  const { proofValue, ...proofConfig } = proof as JsonObject;
  if (proofConfig.type !== "DataIntegrityProof" || proofConfig.cryptosuite !== CRYPTOSUITE) {
    throw new Error(`Pritej DataIntegrityProof me ${CRYPTOSUITE}`);
  }
  if (typeof proofValue !== "string" || !proofValue.startsWith("z")) throw new Error("proofValue duhet të jetë multibase base58btc");
  if (unsecured["@context"] !== undefined) {
    if (proofConfig["@context"] !== undefined && !sameJson(proofConfig["@context"], unsecured["@context"])) return false;
    proofConfig["@context"] = unsecured["@context"];
  }
  const signature = base58btcDecode(proofValue.slice(1));
  if (signature.length !== 64) return false;
  return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, publicKey, signature, await hashData(unsecured, proofConfig));
}
