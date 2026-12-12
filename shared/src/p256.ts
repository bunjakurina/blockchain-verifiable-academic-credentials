// P-256 public keys: SEC1 compression, Multikey form and WebCrypto import/export.
// The compressed key (33 bytes) is what InstitutionRegistry stores on chain.

import { base58btcDecode, base58btcEncode } from "./base58.ts";
import { type Bytes, concatBytes } from "./bytes.ts";

// Curve parameters (FIPS 186-4, secp256r1).
const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;

// Multicodec "p256-pub" (0x1200) as an unsigned varint.
const MULTICODEC_P256_PUB = new Uint8Array([0x80, 0x24]);

export const P256_ALGORITHM = { name: "ECDSA", namedCurve: "P-256" } as const;

/** 65-byte uncompressed point (0x04 || x || y) to 33-byte compressed point. */
export function compressP256(uncompressed: Uint8Array): Bytes {
  if (uncompressed.length !== 65 || uncompressed[0] !== 0x04) {
    throw new Error("expected a 65-byte uncompressed P-256 point");
  }
  const out = new Uint8Array(33);
  out[0] = (uncompressed[64] & 1) === 1 ? 0x03 : 0x02;
  out.set(uncompressed.subarray(1, 33), 1);
  return out;
}

/** 33-byte compressed point to 65-byte uncompressed point. */
export function decompressP256(compressed: Uint8Array): Bytes {
  if (compressed.length !== 33 || (compressed[0] !== 0x02 && compressed[0] !== 0x03)) {
    throw new Error("expected a 33-byte compressed P-256 point");
  }
  const x = toBigInt(compressed.subarray(1));
  if (x >= P) throw new Error("x is not a field element");

  // y^2 = x^3 - 3x + b; p = 3 mod 4, so sqrt(a) = a^((p + 1) / 4).
  const rhs = mod(x * x * x - 3n * x + B);
  let y = modPow(rhs, (P + 1n) / 4n);
  if (mod(y * y) !== rhs) throw new Error("point is not on the P-256 curve");
  if (Number(y & 1n) !== (compressed[0] & 1)) y = P - y;

  const out = new Uint8Array(65);
  out[0] = 0x04;
  out.set(compressed.subarray(1), 1);
  out.set(fromBigInt(y), 33);
  return out;
}

/** Compressed key to Multikey ("z" + base58btc of the multicodec prefix and key). */
export function p256ToMultikey(compressed: Uint8Array): string {
  if (compressed.length !== 33) throw new Error("expected a 33-byte compressed P-256 key");
  return "z" + base58btcEncode(concatBytes(MULTICODEC_P256_PUB, compressed));
}

/** Multikey back to the 33-byte compressed key. */
export function multikeyToP256(multikey: string): Bytes {
  if (!multikey.startsWith("z")) throw new Error("Multikey must be base58btc (z...)");
  const bytes = base58btcDecode(multikey.slice(1));
  if (
    bytes.length !== 35 ||
    bytes[0] !== MULTICODEC_P256_PUB[0] ||
    bytes[1] !== MULTICODEC_P256_PUB[1]
  ) {
    throw new Error("Multikey is not a P-256 public key");
  }
  return bytes.slice(2);
}

/** Imports a compressed (33) or uncompressed (65) public key for ECDSA verify. */
export async function importP256PublicKey(key: Uint8Array): Promise<CryptoKey> {
  const raw = key.length === 33 ? decompressP256(key) : new Uint8Array(key);
  if (raw.length !== 65) throw new Error("expected a 33- or 65-byte P-256 public key");
  return crypto.subtle.importKey("raw", raw, P256_ALGORITHM, true, ["verify"]);
}

/** Exports a P-256 public CryptoKey as the 33-byte compressed point. */
export async function exportCompressedP256(publicKey: CryptoKey): Promise<Bytes> {
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", publicKey));
  return compressP256(raw);
}

function mod(a: bigint): bigint {
  const r = a % P;
  return r >= 0n ? r : r + P;
}

function modPow(base: bigint, exponent: bigint): bigint {
  let result = 1n;
  let b = mod(base);
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = mod(result * b);
    b = mod(b * b);
    e >>= 1n;
  }
  return result;
}

function toBigInt(bytes: Uint8Array): bigint {
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  return value;
}

function fromBigInt(value: bigint): Bytes {
  const out = new Uint8Array(32);
  for (let i = 31; i >= 0; i--) {
    out[i] = Number(value & 0xffn);
    value >>= 8n;
  }
  return out;
}
