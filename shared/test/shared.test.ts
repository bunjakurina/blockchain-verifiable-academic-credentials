import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addEcdsaJcsProof,
  base58btcDecode,
  base58btcEncode,
  canonicalize,
  compressP256,
  credentialDigest,
  decompressP256,
  exportCompressedP256,
  fromBase64Url,
  importP256PublicKey,
  multikeyToP256,
  openCopy,
  p256ToMultikey,
  parseVerificationLink,
  sealCopy,
  toBase64Url,
  verifyEcdsaJcsProof,
  webCryptoSigner,
} from "../src/index";

test("JCS sorts members, normalises numbers and drops undefined", () => {
  assert.equal(canonicalize({ b: 1, a: [3.5, 1e30, 0.002, -0, 4.5], c: "ë", d: undefined }), '{"a":[3.5,1e+30,0.002,0,4.5],"b":1,"c":"ë"}');
  assert.equal(canonicalize({ z: true, é: null, A: { y: [], x: {} } }), '{"A":{"x":{},"y":[]},"z":true,"é":null}');
  assert.equal(canonicalize("a\nb\"c"), '"a\\nb\\"c"');
  assert.throws(() => canonicalize({ n: Number.NaN }));
});

test("base58btc round trip keeps leading zeros", () => {
  const data = new Uint8Array([0, 0, 1, 2, 3, 255, 128]);
  assert.deepEqual(base58btcDecode(base58btcEncode(data)), data);
  assert.equal(base58btcEncode(new Uint8Array([0, 0, 0])), "111");
  assert.equal(base58btcEncode(new TextEncoder().encode("hello world")), "StV1DL6CwTryKyV");
});

test("base64url round trip", () => {
  for (const n of [0, 1, 2, 3, 16, 17]) {
    const b = crypto.getRandomValues(new Uint8Array(n));
    assert.deepEqual(fromBase64Url(toBase64Url(b)), b);
  }
  assert.throws(() => fromBase64Url("a+b"));
});

test("P-256 compression and Multikey", async () => {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const compressed = compressP256(raw);
  assert.deepEqual(decompressP256(compressed), raw);
  assert.deepEqual(await exportCompressedP256(pair.publicKey), compressed);
  const mk = p256ToMultikey(compressed);
  assert.ok(mk.startsWith("zDn"), mk);
  assert.deepEqual(multikeyToP256(mk), compressed);
});

test("ecdsa-jcs-2019 proof signs and detects tampering", async () => {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const vc = {
    "@context": ["https://www.w3.org/ns/credentials/v2"],
    type: ["VerifiableCredential"],
    issuer: { id: "did:web:uni-pr.edu", name: "UP" },
    validFrom: "2026-12-06T10:00:00Z",
    credentialSubject: { givenName: "Arta", familyName: "Krasniqi", averageGrade: 9.12 },
  };
  const signed = await addEcdsaJcsProof(vc, { verificationMethod: "did:web:uni-pr.edu#seal-1", sign: webCryptoSigner(pair.privateKey) });
  assert.equal(signed.proof.cryptosuite, "ecdsa-jcs-2019");
  const pub = await importP256PublicKey(await exportCompressedP256(pair.publicKey));
  assert.equal(await verifyEcdsaJcsProof(signed, pub), true);
  // Member order does not matter (JCS), content does.
  const reordered = JSON.parse(JSON.stringify({ proof: signed.proof, ...vc }));
  assert.equal(await verifyEcdsaJcsProof(reordered, pub), true);
  assert.equal(await credentialDigest(reordered), await credentialDigest(signed));
  const tampered = structuredClone(signed);
  tampered.credentialSubject.averageGrade = 9.9;
  assert.equal(await verifyEcdsaJcsProof(tampered, pub), false);
  assert.notEqual(await credentialDigest(tampered), await credentialDigest(signed));
});

test("verification copy opens only with its key and id", async () => {
  const id = crypto.randomUUID();
  const payload = { vc: { a: "Arta Krasniqi" }, receipt: { blockNumber: 7 } };
  const { key, envelope } = await sealCopy(id, payload);
  assert.equal(key.length, 22);
  assert.deepEqual(await openCopy(id, envelope, key), payload);
  const other = (await sealCopy(id, payload)).key;
  await assert.rejects(openCopy(id, envelope, other));
  await assert.rejects(openCopy(crypto.randomUUID(), envelope, key));
  const link = `http://localhost:5173/v/${id}#k=${key}`;
  assert.deepEqual(parseVerificationLink(link), { copyId: id, key });
  assert.equal(parseVerificationLink(`http://localhost:5173/v/${id}`), null);
});
