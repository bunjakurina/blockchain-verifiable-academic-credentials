// The institution's electronic seal: ECDSA P-256 with the ecdsa-jcs-2019 cryptosuite. Owner: Rina.
// Demo: the private key comes from SEAL_KEY_PKCS8 in the local .env and lives in this process.
// Production: the key stays inside an HSM/KMS, and only the signing call below changes.

import {
  addEcdsaJcsProof,
  compressP256,
  fromBase64Url,
  type DiplomaCredential,
  type SealedDiplomaCredential,
} from "@academic/shared";

export interface SealSettings {
  /** PKCS#8 DER of the P-256 private key, base64url (SEAL_KEY_PKCS8). */
  sealKeyPkcs8: string;
  /** did:web of the institution (ISSUER_DID). */
  issuerDid: string;
  /** Key id registered in InstitutionRegistry (SEAL_KEY_ID). */
  sealKeyId: string;
}

export interface Seal {
  /** ISSUER_DID + "#" + SEAL_KEY_ID: the key a verifier looks up in InstitutionRegistry. */
  verificationMethod(): string;
  /** Adds the ecdsa-jcs-2019 proof. The digest to anchor is taken from the result. */
  sealCredential(credential: DiplomaCredential): Promise<SealedDiplomaCredential>;
  /** The 33-byte compressed public key, as registered in InstitutionRegistry. */
  sealPublicKey(): Promise<Uint8Array>;
}

const P256 = { name: "ECDSA", namedCurve: "P-256" } as const;

/** Reads the seal settings from the backend's env (Config.env). */
export function sealSettingsFromEnv(env: Readonly<Record<string, string>>): SealSettings {
  return { sealKeyPkcs8: env.SEAL_KEY_PKCS8 ?? "", issuerDid: env.ISSUER_DID ?? "", sealKeyId: env.SEAL_KEY_ID ?? "" };
}

export function createSeal(settings: SealSettings): Seal {
  if (!settings.sealKeyPkcs8) throw new Error("SEAL_KEY_PKCS8 is empty. Run `npm run setup`.");
  if (!settings.issuerDid.startsWith("did:")) throw new Error("ISSUER_DID must be a DID.");
  if (!settings.sealKeyId || /[#\s]/.test(settings.sealKeyId)) throw new Error("SEAL_KEY_ID must be a non-empty id without '#' or spaces.");

  const pkcs8 = fromBase64Url(settings.sealKeyPkcs8);
  // The signing key is not extractable. A second, extractable import exists only to derive the public key.
  let signingKey: Promise<CryptoKey> | undefined;
  let publicKey: Promise<Uint8Array> | undefined;

  const loadSigningKey = () => (signingKey ??= crypto.subtle.importKey("pkcs8", pkcs8, P256, false, ["sign"]));

  const verificationMethod = () => `${settings.issuerDid}#${settings.sealKeyId}`;

  return {
    verificationMethod,

    async sealCredential(credential) {
      if (credential.proof) throw new Error("credential is already sealed");
      const sealed = await addEcdsaJcsProof(
        credential as DiplomaCredential & Record<string, unknown>,
        await loadSigningKey(),
        verificationMethod(),
      );
      return sealed as SealedDiplomaCredential;
    },

    sealPublicKey() {
      publicKey ??= (async () => {
        const key = await crypto.subtle.importKey("pkcs8", pkcs8, P256, true, ["sign"]);
        const jwk = await crypto.subtle.exportKey("jwk", key);
        if (!jwk.x || !jwk.y) throw new Error("SEAL_KEY_PKCS8 is not a P-256 key");
        const raw = new Uint8Array(65);
        raw[0] = 4;
        raw.set(fromBase64Url(jwk.x), 1);
        raw.set(fromBase64Url(jwk.y), 33);
        return compressP256(raw);
      })();
      return publicKey;
    },
  };
}
