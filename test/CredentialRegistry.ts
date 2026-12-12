import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture, time } from "@nomicfoundation/hardhat-toolbox/network-helpers";

const Status = { None: 0n, Issued: 1n, Active: 2n, Suspended: 3n, Revoked: 4n, Expired: 5n };

// Fictional data only.
const TITLE = "Bachelor në Shkenca Kompjuterike";
const STUDENT_ID_HASH = ethers.keccak256(ethers.concat([ethers.id("demo-salt-A001"), ethers.toUtf8Bytes("A001")]));
const DOC_HASH = ethers.sha256(ethers.toUtf8Bytes('{"id":"urn:uuid:demo-diploma-1"}'));
const OTHER_DOC_HASH = ethers.sha256(ethers.toUtf8Bytes('{"id":"urn:uuid:demo-diploma-2"}'));
const IPFS_CID = "local-" + ethers.sha256(ethers.toUtf8Bytes("demo-pdf-1")).slice(2);
const REASON = "Gabim në të dhënat e diplomës";

describe("CredentialRegistry", function () {
  async function deployFixture() {
    const [platformAdmin, uniAdmin, issuer, otherAdmin, otherIssuer, stranger] = await ethers.getSigners();

    const institutions = await ethers.deployContract("InstitutionRegistry");
    await institutions.registerInstitution("Universiteti Demo i Prishtinës", "demo-metadata", uniAdmin.address);
    await institutions.registerInstitution("Kolegji Demo", "demo-metadata-2", otherAdmin.address);
    await institutions.approveInstitution(1n);
    await institutions.approveInstitution(2n);
    await institutions.connect(uniAdmin).authorizeIssuer(1n, issuer.address);
    await institutions.connect(otherAdmin).authorizeIssuer(2n, otherIssuer.address);

    const registry = await ethers.deployContract("CredentialRegistry", [await institutions.getAddress()]);
    return { institutions, registry, platformAdmin, uniAdmin, issuer, otherAdmin, otherIssuer, stranger, uniId: 1n, otherId: 2n };
  }

  async function issuedFixture() {
    const ctx = await deployFixture();
    await ctx.registry.connect(ctx.issuer).issueCredential(ctx.uniId, STUDENT_ID_HASH, TITLE, DOC_HASH, IPFS_CID, 0);
    return { ...ctx, id: 1n };
  }

  it("1. authorized issuer can issue and the event is emitted", async function () {
    const { registry, issuer, uniId } = await loadFixture(deployFixture);

    await expect(registry.connect(issuer).issueCredential(uniId, STUDENT_ID_HASH, TITLE, DOC_HASH, IPFS_CID, 0))
      .to.emit(registry, "CredentialIssued")
      .withArgs(1n, uniId, issuer.address, STUDENT_ID_HASH, TITLE, DOC_HASH, IPFS_CID, 0n);
    expect(await registry.totalIssued()).to.equal(1n);
  });

  it("2. a stranger cannot issue", async function () {
    const { registry, stranger, uniId } = await loadFixture(deployFixture);

    await expect(registry.connect(stranger).issueCredential(uniId, STUDENT_ID_HASH, TITLE, DOC_HASH, IPFS_CID, 0))
      .to.be.revertedWithCustomError(registry, "NotAuthorizedIssuer")
      .withArgs(stranger.address);
    expect(await registry.totalIssued()).to.equal(0n);
  });

  it("3. an issuer cannot issue for another institution id", async function () {
    const { registry, issuer, otherId } = await loadFixture(deployFixture);

    await expect(registry.connect(issuer).issueCredential(otherId, STUDENT_ID_HASH, TITLE, DOC_HASH, IPFS_CID, 0))
      .to.be.revertedWithCustomError(registry, "WrongInstitution")
      .withArgs(issuer.address, otherId);
  });

  it("4. the same docHash cannot be issued twice, and getByDocHash returns the first id", async function () {
    const { registry, issuer, uniId, id } = await loadFixture(issuedFixture);

    await expect(registry.connect(issuer).issueCredential(uniId, STUDENT_ID_HASH, TITLE, DOC_HASH, IPFS_CID, 0))
      .to.be.revertedWithCustomError(registry, "DocHashAlreadyIssued")
      .withArgs(DOC_HASH, id);
    expect(await registry.getByDocHash(DOC_HASH)).to.equal(id);
    expect(await registry.getByDocHash(OTHER_DOC_HASH)).to.equal(0n);
  });

  it("5. getCredential returns docHash, ipfsCid and Issued", async function () {
    const { registry, issuer, uniId, id } = await loadFixture(issuedFixture);

    const c = await registry.getCredential(id);
    expect(c.id).to.equal(id);
    expect(c.institutionId).to.equal(uniId);
    expect(c.studentIdHash).to.equal(STUDENT_ID_HASH);
    expect(c.title).to.equal(TITLE);
    expect(c.docHash).to.equal(DOC_HASH);
    expect(c.ipfsCid).to.equal(IPFS_CID);
    expect(c.status).to.equal(Status.Issued);
    expect(c.issuer).to.equal(issuer.address);
    expect(await registry.computeStatus(id)).to.equal(Status.Issued);
  });

  it("6. issuer can revoke, the event is emitted, the status is Revoked", async function () {
    const { registry, issuer, id } = await loadFixture(issuedFixture);

    await expect(registry.connect(issuer).revokeCredential(id, REASON))
      .to.emit(registry, "CredentialRevoked")
      .withArgs(id, issuer.address, REASON)
      .and.to.emit(registry, "StatusChanged")
      .withArgs(id, Status.Revoked);

    const c = await registry.getCredential(id);
    expect(c.status).to.equal(Status.Revoked);
    expect(c.revokeReason).to.equal(REASON);
    expect(c.revokedAt).to.be.greaterThan(0n);
    expect(await registry.computeStatus(id)).to.equal(Status.Revoked);
    expect(await registry.totalRevoked()).to.equal(1n);

    await expect(registry.connect(issuer).revokeCredential(id, REASON))
      .to.be.revertedWithCustomError(registry, "AlreadyRevoked")
      .withArgs(id);
  });

  it("7. another institution's issuer cannot revoke", async function () {
    const { registry, otherIssuer, otherAdmin, id } = await loadFixture(issuedFixture);

    await expect(registry.connect(otherIssuer).revokeCredential(id, REASON))
      .to.be.revertedWithCustomError(registry, "NotIssuerOrInstitutionAdmin")
      .withArgs(id, otherIssuer.address);
    await expect(registry.connect(otherAdmin).revokeCredential(id, REASON))
      .to.be.revertedWithCustomError(registry, "NotIssuerOrInstitutionAdmin")
      .withArgs(id, otherAdmin.address);
    expect(await registry.computeStatus(id)).to.equal(Status.Issued);
  });

  it("8. unknown id cannot be revoked", async function () {
    const { registry, issuer } = await loadFixture(issuedFixture);

    await expect(registry.connect(issuer).revokeCredential(2n, REASON))
      .to.be.revertedWithCustomError(registry, "UnknownCredential")
      .withArgs(2n);
    await expect(registry.connect(issuer).revokeCredential(0n, REASON))
      .to.be.revertedWithCustomError(registry, "UnknownCredential")
      .withArgs(0n);
  });

  it("9. suspend then reactivate ends in Active", async function () {
    const { registry, issuer, uniAdmin, id } = await loadFixture(issuedFixture);

    await expect(registry.connect(issuer).suspendCredential(id))
      .to.emit(registry, "StatusChanged")
      .withArgs(id, Status.Suspended);
    expect(await registry.computeStatus(id)).to.equal(Status.Suspended);

    // The institution admin may act on the credential too.
    await expect(registry.connect(uniAdmin).reactivateCredential(id))
      .to.emit(registry, "StatusChanged")
      .withArgs(id, Status.Active);
    expect(await registry.computeStatus(id)).to.equal(Status.Active);

    await expect(registry.connect(issuer).reactivateCredential(id))
      .to.be.revertedWithCustomError(registry, "InvalidStatus")
      .withArgs(id, Status.Active);
  });

  it("10. suspend of a revoked credential reverts", async function () {
    const { registry, issuer, id } = await loadFixture(issuedFixture);

    await registry.connect(issuer).revokeCredential(id, REASON);
    await expect(registry.connect(issuer).suspendCredential(id))
      .to.be.revertedWithCustomError(registry, "InvalidStatus")
      .withArgs(id, Status.Revoked);
  });

  it("11. computeStatus returns Expired after the date and refreshStatus stores it", async function () {
    const { registry, issuer, stranger, uniId } = await loadFixture(deployFixture);

    const expiresAt = BigInt(await time.latest()) + 3600n;
    await registry.connect(issuer).issueCredential(uniId, STUDENT_ID_HASH, TITLE, DOC_HASH, IPFS_CID, expiresAt);

    await expect(registry.connect(stranger).refreshStatus(1n))
      .to.be.revertedWithCustomError(registry, "NotExpired")
      .withArgs(1n);

    await time.increaseTo(expiresAt);
    expect(await registry.computeStatus(1n)).to.equal(Status.Expired);
    expect((await registry.getCredential(1n)).status).to.equal(Status.Issued);

    await expect(registry.connect(stranger).refreshStatus(1n))
      .to.emit(registry, "StatusChanged")
      .withArgs(1n, Status.Expired);
    expect((await registry.getCredential(1n)).status).to.equal(Status.Expired);

    await expect(registry.connect(stranger).refreshStatus(1n))
      .to.be.revertedWithCustomError(registry, "NotExpired")
      .withArgs(1n);
  });

  it("12. empty docHash reverts", async function () {
    const { registry, issuer, uniId } = await loadFixture(deployFixture);

    await expect(
      registry.connect(issuer).issueCredential(uniId, STUDENT_ID_HASH, TITLE, ethers.ZeroHash, IPFS_CID, 0),
    ).to.be.revertedWithCustomError(registry, "EmptyDocHash");
    expect(await registry.getByDocHash(ethers.ZeroHash)).to.equal(0n);
  });
});
