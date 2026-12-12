// P-256 public keys: compressed form (stored on chain), uncompressed form (what WebCrypto
// imports) and Multikey (publicKeyMultibase in DID documents, "zDn…").
import { base58btcDecode, base58btcEncode } from "./base58";
import { type Bytes, concatBytes, fromHex, toHex } from "./bytes";

const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
const MULTICODEC_P256_PUB = new Uint8Array([0x80, 0x24]); // varint of 0x1200

function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n;
  base %= mod;
  while (exp > 0n) {
    if (exp & 1n) result = (result * base) % mod;
    base = (base * base) % mod;
    exp >>= 1n;
  }
  return result;
}

export function compressP256(uncompressed: Uint8Array): Bytes {
  if (uncompressed.length !== 65 || uncompressed[0] !== 0x04) throw new Error("Pritej pikë P-256 e pangjeshur (65 bajtë)");
  const out = new Uint8Array(33);
  out[0] = uncompressed[64] & 1 ? 0x03 : 0x02;
  out.set(uncompressed.subarray(1, 33), 1);
  return out;
}

export function decompressP256(compressed: Uint8Array): Bytes {
  if (compressed.length !== 33 || (compressed[0] !== 0x02 && compressed[0] !== 0x03)) {
    throw new Error("Çelës P-256 i ngjeshur i pavlefshëm");
  }
  const x = BigInt("0x" + toHex(compressed.subarray(1)));
  if (x >= P) throw new Error("Koordinata x është jashtë fushës së P-256");
  // y^2 = x^3 - 3x + b (mod p); p = 3 (mod 4), so sqrt(a) = a^((p+1)/4)
  const rhs = (((modPow(x, 3n, P) - 3n * x + B) % P) + P) % P;
  let y = modPow(rhs, (P + 1n) / 4n, P);
  if ((y * y) % P !== rhs) throw new Error("Pika nuk ndodhet në lakoren P-256");
  if ((y & 1n) !== BigInt(compressed[0] & 1)) y = P - y;
  return concatBytes(new Uint8Array([0x04]), compressed.subarray(1), fromHex(y.toString(16).padStart(64, "0")));
}

export function p256ToMultikey(compressed: Uint8Array): string {
  return "z" + base58btcEncode(concatBytes(MULTICODEC_P256_PUB, compressed));
}

export function multikeyToP256(multibase: string): Bytes {
  if (!multibase.startsWith("z")) throw new Error("Multibase duhet të fillojë me z (base58btc)");
  const bytes = base58btcDecode(multibase.slice(1));
  if (bytes.length !== 35 || bytes[0] !== 0x80 || bytes[1] !== 0x24) throw new Error("Nuk është çelës Multikey P-256");
  return bytes.slice(2);
}

export async function importP256PublicKey(compressed: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", decompressP256(compressed), { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
}

export async function exportCompressedP256(publicKey: CryptoKey): Promise<Bytes> {
  return compressP256(new Uint8Array(await crypto.subtle.exportKey("raw", publicKey)));
}
