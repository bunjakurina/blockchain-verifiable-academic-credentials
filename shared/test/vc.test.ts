import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  addEcdsaJcsProof,
  buildDiplomaCredential,
  credentialDigest,
  type DiplomaData,
  exportCompressedP256,
  P256_ALGORITHM,
  verifyEcdsaJcsProof,
} from "../src/index.ts";

// Fictional data only.
const data: DiplomaData = {
  diplomaId: "8f14e45f-ceea-467f-a5d3-6b3a1c9d2e01",
  diplomaNumber: "FIEK-2026-000001",
  student: { studentId: "A001", givenName: "Albina", familyName: "Krasniqi", birthDate: "2003-04-12", birthPlace: "Prishtinë" },
  programme: {
    code: "FIEK-BSC-SK",
    name: "Shkenca Kompjuterike",
    faculty: "Fakulteti i Inxhinierisë Elektrike dhe Kompjuterike",
    level: "Bachelor",
    eqfLevel: 6,
    degreeTitle: "Bachelor i Shkencave (BSc) në Shkenca Kompjuterike",
    accreditation: { agency: "Agjencia Demo e Akreditimit", decision: "ADA-DEMO-2023/011", validUntil: "2028-09-30" },
  },
  ects: 180,
  averageGrade: 9.12,
  completionDate: "2026-07-03",
};
const issuer = { did: "did:web:uni-demo.test", name: "Universiteti Demo i Prishtinës" };
const status = { chainId: 2026, registry: "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512" };
const VALID_FROM = "2026-07-10T09:00:00Z";
const build = (d: DiplomaData = data) => buildDiplomaCredential(d, issuer, status, VALID_FROM);

describe("Diploma VC", () => {
  it("1. the same data gives the same digest", async () => {
    const a = await credentialDigest(build());
    const b = await credentialDigest(build(structuredClone(data)));
    assert.match(a, /^0x[0-9a-f]{64}$/);
    assert.equal(a, b);

    // Key order does not matter: the digest is taken over the JCS form.
    const reordered = Object.fromEntries(Object.entries(build()).reverse());
    assert.equal(await credentialDigest(reordered), a);

    const vc = build();
    assert.deepEqual(vc.type, ["VerifiableCredential", "DiplomaCredential"]);
    assert.equal(vc.id, `urn:uuid:${data.diplomaId}`);
    assert.deepEqual(vc.credentialStatus, status);
  });

  it("2. changing averageGrade changes the digest", async () => {
    const original = await credentialDigest(build());
    const changed = await credentialDigest(build({ ...data, averageGrade: 9.13 }));
    assert.notEqual(changed, original);
  });

  it("3. a sealed credential verifies with verifyEcdsaJcsProof and the public key", async () => {
    const keys = await crypto.subtle.generateKey(P256_ALGORITHM, true, ["sign", "verify"]);
    const publicKey = await exportCompressedP256(keys.publicKey);
    const sealed = await addEcdsaJcsProof(build() as unknown as Record<string, unknown>, keys.privateKey, "did:web:uni-demo.test#seal-2026");

    assert.equal(await verifyEcdsaJcsProof(sealed, publicKey), true);
    // The anchored digest covers the proof, so it differs from the unsealed one.
    assert.notEqual(await credentialDigest(sealed), await credentialDigest(build()));

    const tampered = structuredClone(sealed) as typeof sealed & { credentialSubject: { achievement: { averageGrade: number } } };
    tampered.credentialSubject.achievement.averageGrade = 10;
    assert.equal(await verifyEcdsaJcsProof(tampered, publicKey), false);
  });
});
