// The verification copy behind the QR code.
// QR: {PUBLIC_URL}/v/<copyId>#k=<base64url 128-bit key>
// The portal stores only AES-128-GCM(gzip(JSON {vc, receipt})). Browsers never send the URL
// fragment (#k=…) to the server, so the portal cannot read the copies it serves, and a leak of
// its storage reveals nothing. The copy id is bound to the ciphertext as additional data.
import { type Bytes, fromBase64Url, fromUtf8, toBase64Url, utf8 } from "./bytes";

export interface CopyEnvelope {
  v: 1;
  alg: "A128GCM";
  zip: "gzip";
  iv: string;
  ct: string;
}

async function pipe(data: Bytes, transform: CompressionStream | DecompressionStream): Promise<Bytes> {
  const stream = new Blob([data]).stream().pipeThrough(transform as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const aad = (copyId: string) => utf8(`kadis-copy:${copyId}`);

export async function sealCopy(copyId: string, payload: unknown): Promise<{ key: string; envelope: CopyEnvelope }> {
  const rawKey = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt"]);
  const plain = await pipe(utf8(JSON.stringify(payload)), new CompressionStream("gzip"));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(copyId) }, key, plain));
  return { key: toBase64Url(rawKey), envelope: { v: 1, alg: "A128GCM", zip: "gzip", iv: toBase64Url(iv), ct: toBase64Url(ct) } };
}

export async function openCopy<T = unknown>(copyId: string, envelope: CopyEnvelope, key: string): Promise<T> {
  if (envelope?.v !== 1 || envelope.alg !== "A128GCM" || envelope.zip !== "gzip") throw new Error("Format i panjohur i kopjes");
  const rawKey = fromBase64Url(key);
  if (rawKey.length !== 16) throw new Error("Çelësi në lidhje duhet të ketë 128 bit");
  const aesKey = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["decrypt"]);
  let plain: Bytes;
  try {
    plain = new Uint8Array(
      await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64Url(envelope.iv), additionalData: aad(copyId) }, aesKey, fromBase64Url(envelope.ct)),
    );
  } catch {
    throw new Error("Kopja nuk u dekriptua: çelësi në lidhje është i gabuar ose kopja është ndryshuar");
  }
  return JSON.parse(fromUtf8(await pipe(plain, new DecompressionStream("gzip")))) as T;
}

/** Splits a verification link into the copy id and the key from its fragment. */
export function parseVerificationLink(link: string): { copyId: string; key: string } | null {
  const m = /\/v\/([0-9a-fA-F-]{36})\/?(?:\?[^#]*)?#(?:.*&)?k=([A-Za-z0-9_-]{22})/.exec(link.trim());
  return m ? { copyId: m[1].toLowerCase(), key: m[2] } : null;
}
