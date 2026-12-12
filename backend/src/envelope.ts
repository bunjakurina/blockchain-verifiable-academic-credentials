// Envelope encryption: each diploma gets its own random data key (DEK); only the DEK wrapped by
// the master key (KEK) is stored. In production the KEK stays inside an HSM/KMS and the
// wrap/unwrap calls go there. Destroying a wrapped DEK makes that record unreadable.
import crypto from "node:crypto";
import { config } from "./config";

const VERSION = 1;

function seal(key: Buffer, plaintext: Buffer, aad: string): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), ct]);
}

function open(key: Buffer, blob: Buffer, aad: string): Buffer {
  if (blob[0] !== VERSION) throw new Error("Format i panjohur i të dhënave të enkriptuara");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, blob.subarray(1, 13));
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(blob.subarray(13, 29));
  return Buffer.concat([decipher.update(blob.subarray(29)), decipher.final()]);
}

export function newDataKey(): { dek: Buffer; wrapped: Buffer } {
  const dek = crypto.randomBytes(32);
  return { dek, wrapped: seal(config.masterKey, dek, "kadis-dek") };
}

export function unwrapDataKey(wrapped: Buffer): Buffer {
  return open(config.masterKey, wrapped, "kadis-dek");
}

/** Additional data that ties a ciphertext to its record and purpose. */
export const aad = (id: string, purpose: string) => `${id}:${purpose}`;

export function encrypt(dek: Buffer, data: Buffer | string, additionalData: string): Buffer {
  return seal(dek, Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8"), additionalData);
}

export function decrypt(dek: Buffer, blob: Buffer, additionalData: string): Buffer {
  return open(dek, blob, additionalData);
}

export function decryptJson<T>(dek: Buffer, blob: Buffer, additionalData: string): T {
  return JSON.parse(decrypt(dek, blob, additionalData).toString("utf8")) as T;
}

export const sha256Hex = (data: Buffer | string) => crypto.createHash("sha256").update(data).digest("hex");
