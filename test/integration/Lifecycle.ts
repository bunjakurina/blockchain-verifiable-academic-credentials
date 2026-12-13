// Credential lifecycle integration tests across the real InstitutionRegistry and CredentialRegistry.
// Owner: Rina. Fictional data only.
import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture, time } from "@nomicfoundation/hardhat-toolbox/network-helpers";

const CredentialStatus = { None: 0n, Issued: 1n, Active: 2n, Suspended: 3n, Revoked: 4n, Expired: 5n };

const TITLE = "Master në Shkenca Kompjuterike";
const STUDENT_ID_HASH = ethers.keccak256(ethers.toUtf8Bytes("demo-salt-A003|A003"));
const DOC_HASH = ethers.sha256(ethers.toUtf8Bytes('{"id":"urn:uuid:demo-lifecycle-1"}'));
const IPFS_CID = "local-demo-lifecycle-1";
const ONE_YEAR = 365 * 24 * 3600;

describe("Integration: credential lifecycle", function () {
  async function issuedFixture() {
    const [platformAdmin, uniAdmin, issuer, stranger] = await ethers.getSigners();

    const institutions = await ethers.deployContract("InstitutionRegistry");
    await institutions.registerInstitution("Universiteti Demo i Prishtinës", "demo-metadata", uniAdmin.address);
    const uniId = 1n;
    await institutions.approveInstitution(uniId);
    await institutions.connect(uniAdmin).authorizeIssuer(uniId, issuer.address);

    const credentials = await ethers.deployContract("CredentialRegistry", [await institutions.getAddress()]);
    return { institutions, credentials, platformAdmin, uniAdmin, issuer, stranger, uniId };
  }

  /** Issues one credential that expires in a year. */
  async function expiringFixture() {
    const ctx = await issuedFixture();
    const expiresAt = BigInt((await time.latest()) + ONE_YEAR);
    await ctx.credentials.connect(ctx.issuer).issueCredential(ctx.uniId, STUDENT_ID_HASH, TITLE, DOC_HASH, IPFS_CID, expiresAt);
    return { ...ctx, credentialId: 1n, expiresAt };
  }

  it("1. issue, suspend and reactivate end in Active", async function () {
    const { credentials, issuer, uniAdmin, uniId } = await loadFixture(issuedFixture);

    await credentials.connect(issuer).issueCredential(uniId, STUDENT_ID_HASH, TITLE, DOC_HASH, IPFS_CID, 0);
    const id = await credentials.getByDocHash(DOC_HASH);
    expect(id).to.equal(1n);
    expect(await credentials.computeStatus(id)).to.equal(CredentialStatus.Issued);

    await expect(credentials.connect(issuer).suspendCredential(id))
      .to.emit(credentials, "StatusChanged")
      .withArgs(id, CredentialStatus.Suspended);
    expect(await credentials.computeStatus(id)).to.equal(CredentialStatus.Suspended);

    // The institution admin may lift the suspension too, not only the issuer.
    await expect(credentials.connect(uniAdmin).reactivateCredential(id))
      .to.emit(credentials, "StatusChanged")
      .withArgs(id, CredentialStatus.Active);

    expect(await credentials.computeStatus(id)).to.equal(CredentialStatus.Active);
    const c = await credentials.getCredential(id);
    expect(c.status).to.equal(CredentialStatus.Active);
    expect(c.revokedAt).to.equal(0n);
    expect(await credentials.totalRevoked()).to.equal(0n);
  });

  it("2. refreshStatus on a past expiry stores Expired, and revoke from Expired reverts", async function () {
    const { credentials, issuer, stranger, credentialId, expiresAt } = await loadFixture(expiringFixture);

    // Before the expiry nothing can be refreshed.
    await expect(credentials.refreshStatus(credentialId))
      .to.be.revertedWithCustomError(credentials, "NotExpired")
      .withArgs(credentialId);

    await time.increaseTo(expiresAt);
    // computeStatus already reports Expired, while the stored status is still Issued.
    expect(await credentials.computeStatus(credentialId)).to.equal(CredentialStatus.Expired);
    expect((await credentials.getCredential(credentialId)).status).to.equal(CredentialStatus.Issued);

    // Anyone may store the expiry.
    await expect(credentials.connect(stranger).refreshStatus(credentialId))
      .to.emit(credentials, "StatusChanged")
      .withArgs(credentialId, CredentialStatus.Expired);
    expect((await credentials.getCredential(credentialId)).status).to.equal(CredentialStatus.Expired);

    // A second refresh has nothing to do.
    await expect(credentials.refreshStatus(credentialId))
      .to.be.revertedWithCustomError(credentials, "NotExpired")
      .withArgs(credentialId);

    // The contract does not revoke an expired credential.
    await expect(credentials.connect(issuer).revokeCredential(credentialId, "data-error"))
      .to.be.revertedWithCustomError(credentials, "InvalidStatus")
      .withArgs(credentialId, CredentialStatus.Expired);
    expect(await credentials.totalRevoked()).to.equal(0n);
    expect(await credentials.computeStatus(credentialId)).to.equal(CredentialStatus.Expired);
  });

  it("3. a revoked credential whose expiry has also passed still reads as Revoked", async function () {
    const { credentials, uniAdmin, credentialId, expiresAt } = await loadFixture(expiringFixture);

    await expect(credentials.connect(uniAdmin).revokeCredential(credentialId, "senate-decision"))
      .to.emit(credentials, "CredentialRevoked")
      .withArgs(credentialId, (await credentials.getCredential(credentialId)).issuer, "senate-decision");

    await time.increaseTo(expiresAt + 1n);

    // Revoked wins over Expired.
    expect(await credentials.computeStatus(credentialId)).to.equal(CredentialStatus.Revoked);
    const c = await credentials.getCredential(credentialId);
    expect(c.status).to.equal(CredentialStatus.Revoked);
    expect(c.revokeReason).to.equal("senate-decision");
    expect(c.revokedAt).to.be.lessThan(expiresAt);

    // It cannot be turned into Expired, and it cannot be revoked twice.
    await expect(credentials.refreshStatus(credentialId))
      .to.be.revertedWithCustomError(credentials, "NotExpired")
      .withArgs(credentialId);
    await expect(credentials.connect(uniAdmin).revokeCredential(credentialId, "fraud"))
      .to.be.revertedWithCustomError(credentials, "AlreadyRevoked")
      .withArgs(credentialId);
    expect(await credentials.totalRevoked()).to.equal(1n);
  });
});
