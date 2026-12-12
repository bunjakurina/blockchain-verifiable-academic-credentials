import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";

const Result = {
  UnknownId: 0n,
  EmptyHash: 1n,
  Revoked: 2n,
  Expired: 3n,
  Suspended: 4n,
  InstitutionInactive: 5n,
  HashMismatch: 6n,
  Valid: 7n,
};
const CredentialStatus = { None: 0, Issued: 1, Active: 2, Suspended: 3, Revoked: 4, Expired: 5 };

const DOC_HASH = ethers.id("sealed VC of A001");
const OTHER_HASH = ethers.id("tampered VC of A001");
const ID = 1n;

describe("VerificationLog", function () {
  async function deployFixture() {
    const [governor, institutionAdmin, issuer, verifier, stranger] = await ethers.getSigners();

    const institutions = await ethers.deployContract("InstitutionRegistry");
    await institutions.registerInstitution("Universiteti Demo i Prishtinës", "local-demo", institutionAdmin.address);
    await institutions.approveInstitution(1n);
    await institutions.authorizeVerifier(verifier.address);

    // CredentialRegistry's logic is not implemented yet, so a test double stands in for it.
    const credentials = await ethers.deployContract("MockCredentialRegistry");
    await credentials.setCredential(ID, 1n, issuer.address, DOC_HASH, CredentialStatus.Active);

    const log = await ethers.deployContract("VerificationLog", [
      await credentials.getAddress(),
      await institutions.getAddress(),
    ]);

    return { institutions, credentials, log, governor, verifier, stranger };
  }

  it("1. matching hash on an issued credential is Valid", async function () {
    const { log, verifier } = await loadFixture(deployFixture);
    await expect(log.connect(verifier).verifyCredential(ID, DOC_HASH))
      .to.emit(log, "CredentialVerified")
      .withArgs(ID, verifier.address, DOC_HASH, Result.Valid);
    expect((await log.getLatestVerification(ID)).result).to.equal(Result.Valid);
  });

  it("2. a different hash is stored as HashMismatch", async function () {
    const { log, verifier } = await loadFixture(deployFixture);
    await log.connect(verifier).verifyCredential(ID, OTHER_HASH);
    const latest = await log.getLatestVerification(ID);
    expect(latest.result).to.equal(Result.HashMismatch);
    expect(latest.docHash).to.equal(OTHER_HASH);
  });

  it("3. revoked credential returns Revoked", async function () {
    const { log, credentials } = await loadFixture(deployFixture);
    await credentials.setStatus(ID, CredentialStatus.Revoked);
    expect(await log.previewVerification(ID, DOC_HASH)).to.equal(Result.Revoked);
  });

  it("4. expired credential returns Expired", async function () {
    const { log, credentials } = await loadFixture(deployFixture);
    await credentials.setStatus(ID, CredentialStatus.Expired);
    expect(await log.previewVerification(ID, DOC_HASH)).to.equal(Result.Expired);
  });

  it("5. suspended credential returns Suspended", async function () {
    const { log, credentials } = await loadFixture(deployFixture);
    await credentials.setStatus(ID, CredentialStatus.Suspended);
    expect(await log.previewVerification(ID, DOC_HASH)).to.equal(Result.Suspended);
  });

  it("6. unknown id reverts and nothing is stored; an empty hash reverts too", async function () {
    const { log, verifier } = await loadFixture(deployFixture);
    await expect(log.connect(verifier).verifyCredential(99n, DOC_HASH))
      .to.be.revertedWithCustomError(log, "UnknownCredential")
      .withArgs(99n);
    await expect(log.connect(verifier).verifyCredential(ID, ethers.ZeroHash)).to.be.revertedWithCustomError(
      log,
      "EmptyHash",
    );
    expect(await log.getVerificationCount(99n)).to.equal(0n);
    expect(await log.getVerificationCount(ID)).to.equal(0n);
  });

  it("7. a failed attempt increases the count", async function () {
    const { log, verifier } = await loadFixture(deployFixture);
    await log.connect(verifier).verifyCredential(ID, OTHER_HASH);
    expect(await log.getVerificationCount(ID)).to.equal(1n);
    await log.connect(verifier).verifyCredential(ID, DOC_HASH);
    expect(await log.getVerificationCount(ID)).to.equal(2n);
  });

  it("8. listVerifications honours offset and limit", async function () {
    const { log, verifier } = await loadFixture(deployFixture);
    for (let i = 0; i < 5; i++) {
      await log.connect(verifier).verifyCredential(ID, i % 2 === 0 ? DOC_HASH : OTHER_HASH);
    }
    const page = await log.listVerifications(ID, 1n, 2n);
    expect(page.length).to.equal(2);
    expect(page[0].result).to.equal(Result.HashMismatch);
    expect(page[1].result).to.equal(Result.Valid);
    expect((await log.listVerifications(ID, 4n, 10n)).length).to.equal(1);
    expect((await log.listVerifications(ID, 5n, 10n)).length).to.equal(0);
    await expect(log.listVerifications(ID, 0n, 0n)).to.be.revertedWithCustomError(log, "InvalidLimit");
    await expect(log.listVerifications(ID, 0n, 51n)).to.be.revertedWithCustomError(log, "InvalidLimit");
  });

  it("9. suspended institution with a matching hash returns InstitutionInactive", async function () {
    const { log, institutions, verifier } = await loadFixture(deployFixture);
    await institutions.suspendInstitution(1n);
    await log.connect(verifier).verifyCredential(ID, DOC_HASH);
    expect((await log.getLatestVerification(ID)).result).to.equal(Result.InstitutionInactive);
  });

  it("10. a non-verifier account cannot call verifyCredential", async function () {
    const { log, institutions, verifier, stranger } = await loadFixture(deployFixture);
    await expect(log.connect(stranger).verifyCredential(ID, DOC_HASH))
      .to.be.revertedWithCustomError(log, "NotVerifier")
      .withArgs(stranger.address);

    await institutions.revokeVerifier(verifier.address);
    await expect(log.connect(verifier).verifyCredential(ID, DOC_HASH)).to.be.revertedWithCustomError(
      log,
      "NotVerifier",
    );
  });

  it("11. previewVerification and verifyCredential return the same result", async function () {
    const { log, credentials, verifier } = await loadFixture(deployFixture);
    for (const [status, hash] of [
      [CredentialStatus.Active, DOC_HASH],
      [CredentialStatus.Active, OTHER_HASH],
      [CredentialStatus.Revoked, DOC_HASH],
    ] as const) {
      await credentials.setStatus(ID, status);
      const preview = await log.previewVerification(ID, hash);
      const stored = await log.connect(verifier).verifyCredential.staticCall(ID, hash);
      expect(stored).to.equal(preview);
    }
  });

  it("12. getLatestVerification returns the second attempt after two submissions", async function () {
    const { log, verifier } = await loadFixture(deployFixture);
    await expect(log.getLatestVerification(ID)).to.be.revertedWithCustomError(log, "NoVerifications");
    await log.connect(verifier).verifyCredential(ID, OTHER_HASH);
    await log.connect(verifier).verifyCredential(ID, DOC_HASH);
    const latest = await log.getLatestVerification(ID);
    expect(latest.result).to.equal(Result.Valid);
    expect(latest.verifier).to.equal(verifier.address);
    expect((await log.getVerifications(ID)).length).to.equal(2);
  });
});
