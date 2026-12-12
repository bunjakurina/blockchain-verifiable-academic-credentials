// W3C Data Integrity proof with the ecdsa-jcs-2019 cryptosuite (P-256, SHA-256).
//
// hashData = SHA-256(JCS(proof options)) || SHA-256(JCS(document without proof))
// proofValue = "z" + base58btc(ECDSA P-256 signature r || s over hashData)

import { base58btcDecode, base58btcEncode } from "./base58.ts";
import { concatBytes, sha256, utf8, type Bytes } from "./bytes.ts";
import { canonicalize } from "./jcs.ts";
import { importP256PublicKey } from "./p256.ts";

export const CRYPTOSUITE = "ecdsa-jcs-2019";
export const PROOF_TYPE = "DataIntegrityProof";

const ECDSA_SHA256 = { name: "ECDSA", hash: "SHA-256" } as const;

export interface DataIntegrityProof {
  type: typeof PROOF_TYPE;
  cryptosuite: typeof CRYPTOSUITE;
  created: string;
  verificationMethod: string;
  proofPurpose: "assertionMethod";
  "@context"?: unknown;
  proofValue: string;
}

export type JsonObject = Record<string, unknown>;
export type Secured<T extends JsonObject> = T & { proof: DataIntegrityProof };

/** A private CryptoKey, or a function that returns the 64-byte r || s signature. */
export type Signer = CryptoKey | ((data: Bytes) => Promise<Uint8Array>);

export async function addEcdsaJcsProof<T extends JsonObject>(
  document: T,
  signer: Signer,
  verificationMethod: string,
  created: string = new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
): Promise<Secured<T>> {
  if ("proof" in document) throw new Error("document already has a proof");

  const options: Omit<DataIntegrityProof, "proofValue"> = {
    type: PROOF_TYPE,
    cryptosuite: CRYPTOSUITE,
    created,
    verificationMethod,
    proofPurpose: "assertionMethod",
  };
  if (document["@context"] !== undefined) options["@context"] = document["@context"];

  const data = await hashData(options, document);
  const signature =
    typeof signer === "function"
      ? await signer(data)
      : new Uint8Array(await crypto.subtle.sign(ECDSA_SHA256, signer, data));
  if (signature.length !== 64) throw new Error("signature must be 64 bytes (r || s)");

  return { ...document, proof: { ...options, proofValue: "z" + base58btcEncode(signature) } };
}

/** Returns true only when the proof is an ecdsa-jcs-2019 proof that the key signed. */
export async function verifyEcdsaJcsProof(
  secured: JsonObject,
  publicKey: CryptoKey | Uint8Array,
): Promise<boolean> {
  const proof = secured.proof as Partial<DataIntegrityProof> | undefined;
  if (!proof || typeof proof !== "object") return false;
  if (proof.type !== PROOF_TYPE || proof.cryptosuite !== CRYPTOSUITE) return false;
  if (proof.proofPurpose !== "assertionMethod") return false;
  if (typeof proof.proofValue !== "string" || !proof.proofValue.startsWith("z")) return false;

  const { proof: _proof, ...document } = secured;
  const { proofValue, ...options } = proof;

  if (
    options["@context"] !== undefined &&
    canonicalize(options["@context"]) !== canonicalize(document["@context"] ?? null)
  ) {
    return false;
  }

  let signature: Bytes;
  try {
    signature = base58btcDecode(proofValue.slice(1));
  } catch {
    return false;
  }
  if (signature.length !== 64) return false;

  const key = publicKey instanceof Uint8Array ? await importP256PublicKey(publicKey) : publicKey;
  const data = await hashData(options, document);
  return crypto.subtle.verify(ECDSA_SHA256, key, signature, data);
}

async function hashData(options: JsonObject, document: JsonObject): Promise<Bytes> {
  const proofHash = await sha256(utf8(canonicalize(options)));
  const documentHash = await sha256(utf8(canonicalize(document)));
  return concatBytes(proofHash, documentHash);
}
