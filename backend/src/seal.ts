// The institution's electronic seal (ECDSA P-256, ecdsa-jcs-2019).
// Demo: the key comes from .env and lives in this process. Production: the key never leaves a
// certified HSM (PKCS#11); only `sign(hashData)` would change here.
import crypto from "node:crypto";
import {
  addEcdsaJcsProof,
  compressP256,
  p256ToMultikey,
  webCryptoSigner,
  type DiplomaCredential,
  type SignedDiplomaCredential,
} from "@academic/shared";
import { config } from "./config";

let privateKey: Promise<CryptoKey> | undefined;

function sealPrivateKey(): Promise<CryptoKey> {
  privateKey ??= globalThis.crypto.subtle.importKey(
    "pkcs8",
    new Uint8Array(Buffer.from(config.sealKeyPkcs8, "base64url")),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  return privateKey;
}

/** Compressed public key of the seal, as registered in InstitutionRegistry. */
export function sealPublicKey(): Uint8Array {
  const key = crypto.createPrivateKey({ key: Buffer.from(config.sealKeyPkcs8, "base64url"), format: "der", type: "pkcs8" });
  const jwk = crypto.createPublicKey(key).export({ format: "jwk" });
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, "base64url"), Buffer.from(jwk.y!, "base64url")]);
  return compressP256(new Uint8Array(raw));
}

export const verificationMethod = () => `${config.issuerDid}#${config.sealKeyId}`;

export async function sealCredential(credential: DiplomaCredential): Promise<SignedDiplomaCredential> {
  return addEcdsaJcsProof(credential, { verificationMethod: verificationMethod(), sign: webCryptoSigner(await sealPrivateKey()) });
}

/** did:web document of the issuer (served at /.well-known/did.json). */
export function didDocument() {
  const vm = verificationMethod();
  return {
    "@context": ["https://www.w3.org/ns/did/v1", "https://w3id.org/security/multikey/v1"],
    id: config.issuerDid,
    verificationMethod: [{ id: vm, type: "Multikey", controller: config.issuerDid, publicKeyMultibase: p256ToMultikey(sealPublicKey()) }],
    assertionMethod: [vm],
  };
}
