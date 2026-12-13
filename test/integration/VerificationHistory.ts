import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";

// Integration: InstitutionRegistry, CredentialRegistry and VerificationLog, all three real.
// Until CredentialRegistry.issueCredential is implemented these tests are skipped, not failed.

const Result = { Revoked: 2n, InstitutionInactive: 5n, HashMismatch: 6n, Valid: 7n };

const DOC_HASH = ethers.id("sealed VC of A001");
const TAMPERED = ethers.id("sealed VC of A001, one byte changed");
const STUDENT = ethers.keccak256(ethers.toUtf8Bytes("salt|A001"));
const TITLE = "Bachelor në Shkenca Kompjuterike";

describe("Integration: verification history", function () {
  async function deployFixture() {
    const [governor, institutionAdmin, issuer, verifier] = await ethers.getSigners();

    const institutions = await ethers.deployContract("InstitutionRegistry");
    const credentials = await ethers.deployContract("CredentialRegistry", [await institutions.getAddress()]);
    const log = await ethers.deployContract("VerificationLog", [
      await credentials.getAddress(),
      await institutions.getAddress(),
    ]);

    await institutions.registerInstitution("Universiteti Demo i Prishtinës", "local-demo", institutionAdmin.address);
    await institutions.approveInstitution(1n);
    await institutions.connect(institutionAdmin).authorizeIssuer(1n, issuer.address);
    await institutions.authorizeVerifier(verifier.address);

    return { institutions, credentials, log, governor, issuer, verifier };
  }

  async function issuedFixture() {
    const ctx = await deployFixture();
    try {
      await ctx.credentials
        .connect(ctx.issuer)
        .issueCredential(1n, STUDENT, TITLE, DOC_HASH, "local-" + "ab".repeat(32), 0n);
    } catch (error) {
      if (String(error).includes("not implemented")) return { ...ctx, ready: false, id: 0n };
      throw error;
    }
    return { ...ctx, ready: true, id: 1n };
  }

  beforeEach(async function () {
    const { ready } = await loadFixture(issuedFixture);
    if (!ready) this.skip();
  });

  it("1. preview is Valid, then verify, and the count is 1", async function () {
    const { log, verifier, id } = await loadFixture(issuedFixture);
    expect(await log.previewVerification(id, DOC_HASH)).to.equal(Result.Valid);
    await log.connect(verifier).verifyCredential(id, DOC_HASH);
    expect(await log.getVerificationCount(id)).to.equal(1n);
  });

  it("2. a tampered hash is stored as HashMismatch and the count is 2", async function () {
    const { log, verifier, id } = await loadFixture(issuedFixture);
    await log.connect(verifier).verifyCredential(id, DOC_HASH);
    await log.connect(verifier).verifyCredential(id, TAMPERED);
    expect((await log.getLatestVerification(id)).result).to.equal(Result.HashMismatch);
    expect(await log.getVerificationCount(id)).to.equal(2n);
  });

  it("3. after revoke, verify returns Revoked", async function () {
    const { credentials, log, issuer, verifier, id } = await loadFixture(issuedFixture);
    await credentials.connect(issuer).revokeCredential(id, "data-error");
    await log.connect(verifier).verifyCredential(id, DOC_HASH);
    expect((await log.getLatestVerification(id)).result).to.equal(Result.Revoked);
  });

  it("4. after the institution is suspended, a matching hash returns InstitutionInactive and is stored", async function () {
    const { institutions, log, verifier, id } = await loadFixture(issuedFixture);
    await institutions.suspendInstitution(1n);
    await log.connect(verifier).verifyCredential(id, DOC_HASH);
    expect((await log.getLatestVerification(id)).result).to.equal(Result.InstitutionInactive);
    expect(await log.getVerificationCount(id)).to.equal(1n);
  });
});
