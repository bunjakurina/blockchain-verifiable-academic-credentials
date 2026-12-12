import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  addEcdsaJcsProof,
  base58btcDecode,
  base58btcEncode,
  canonicalize,
  compressP256,
  decompressP256,
  exportCompressedP256,
  fromBase64Url,
  fromHex,
  multikeyToP256,
  P256_ALGORITHM,
  p256ToMultikey,
  toBase64Url,
  toHex,
  verifyEcdsaJcsProof,
} from "../src/index.ts";

async function newSealKey() {
  return crypto.subtle.generateKey(P256_ALGORITHM, true, ["sign", "verify"]);
}

const credential = {
  "@context": ["https://www.w3.org/ns/credentials/v2"],
  type: ["VerifiableCredential", "DiplomaCredential"],
  issuer: { id: "did:web:uni-demo.test", name: "Universiteti Demo i Prishtinës" },
  validFrom: "2026-07-10T00:00:00Z",
  credentialSubject: {
    studentId: "A001",
    achievement: { title: "Bachelor në Shkenca Kompjuterike", ects: 180, averageGrade: 9.1 },
  },
};

describe("JCS", () => {
  it("1. sorts members by key, recursively", () => {
    assert.equal(canonicalize({ b: 1, a: { d: true, c: null } }), '{"a":{"c":null,"d":true},"b":1}');
  });

  it("2. normalises numbers and drops undefined", () => {
    assert.equal(
      canonicalize({ n: 1.0, e: 1e21, s: 1e-7, z: -0, u: undefined, list: [undefined, 10.5] }),
      '{"e":1e+21,"list":[null,10.5],"n":1,"s":1e-7,"z":0}',
    );
    assert.throws(() => canonicalize({ bad: Number.NaN }));
  });
});

describe("encodings", () => {
  it("3. base58btc round trip keeps leading zeros", () => {
    const bytes = new Uint8Array([0, 0, 0, 1, 2, 255, 128]);
    const text = base58btcEncode(bytes);
    assert.ok(text.startsWith("111"));
    assert.deepEqual(base58btcDecode(text), bytes);
    assert.equal(base58btcEncode(fromHex("0x00010966776006953d5567439e5e39f86a0d273beed61967f6")),
      "16UwLL9Risc3QfPqBUvKofHmBQ7wMtjvM");
  });

  it("4. base64url round trip", () => {
    const bytes = new Uint8Array([251, 255, 191, 0, 1, 62, 63]);
    const text = toBase64Url(bytes);
    assert.match(text, /^[A-Za-z0-9_-]+$/);
    assert.deepEqual(fromBase64Url(text), bytes);
    assert.equal(toHex(fromBase64Url(toBase64Url(new Uint8Array()))), "");
  });
});

describe("P-256", () => {
  it("5. compress then decompress returns the same point", async () => {
    for (let i = 0; i < 5; i++) {
      const { publicKey } = await newSealKey();
      const raw = new Uint8Array(await crypto.subtle.exportKey("raw", publicKey));
      const compressed = compressP256(raw);
      assert.equal(compressed.length, 33);
      assert.deepEqual(decompressP256(compressed), raw);
      assert.deepEqual(await exportCompressedP256(publicKey), compressed);
    }
  });

  it("6. Multikey round trip", async () => {
    const { publicKey } = await newSealKey();
    const compressed = await exportCompressedP256(publicKey);
    const multikey = p256ToMultikey(compressed);
    assert.ok(multikey.startsWith("zDn"), "P-256 Multikeys start with zDn");
    assert.deepEqual(multikeyToP256(multikey), compressed);
  });
});

describe("ecdsa-jcs-2019", () => {
  it("7. a proof verifies with the right key and not with another key", async () => {
    const seal = await newSealKey();
    const other = await newSealKey();
    const secured = await addEcdsaJcsProof(
      credential,
      seal.privateKey,
      "did:web:uni-demo.test#seal-2026-1",
      "2026-07-10T12:00:00Z",
    );
    assert.equal(secured.proof.cryptosuite, "ecdsa-jcs-2019");
    assert.deepEqual(secured.proof["@context"], credential["@context"]);
    assert.ok(await verifyEcdsaJcsProof(secured, seal.publicKey));
    assert.ok(await verifyEcdsaJcsProof(secured, await exportCompressedP256(seal.publicKey)));
    assert.equal(await verifyEcdsaJcsProof(secured, other.publicKey), false);
  });

  it("8. changing one field of the document or the proof makes it fail", async () => {
    const seal = await newSealKey();
    const secured = await addEcdsaJcsProof(credential, seal.privateKey, "did:web:uni-demo.test#seal-2026-1");

    const changedGrade = structuredClone(secured);
    changedGrade.credentialSubject.achievement.averageGrade = 10;
    assert.equal(await verifyEcdsaJcsProof(changedGrade, seal.publicKey), false);

    const changedKeyId = structuredClone(secured);
    changedKeyId.proof.verificationMethod = "did:web:uni-demo.test#seal-2026-2";
    assert.equal(await verifyEcdsaJcsProof(changedKeyId, seal.publicKey), false);

    assert.equal(await verifyEcdsaJcsProof(credential, seal.publicKey), false);
  });
});
