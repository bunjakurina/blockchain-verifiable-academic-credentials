import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";

const Status = { None: 0n, Pending: 1n, Approved: 2n, Suspended: 3n, Closed: 4n };

const NAME = "Universiteti Fiktiv";
const CID = "bafy-fictional-metadata";

describe("InstitutionRegistry", function () {
  async function deployFixture() {
    const [platformAdmin, institutionAdmin, issuer, stranger, newAdmin] = await ethers.getSigners();
    const registry = await ethers.deployContract("InstitutionRegistry");
    return { registry, platformAdmin, institutionAdmin, issuer, stranger, newAdmin };
  }

  async function registeredFixture() {
    const ctx = await deployFixture();
    await ctx.registry.registerInstitution(NAME, CID, ctx.institutionAdmin.address);
    return { ...ctx, id: 1n };
  }

  async function approvedFixture() {
    const ctx = await registeredFixture();
    await ctx.registry.approveInstitution(ctx.id);
    return ctx;
  }

  async function withIssuerFixture() {
    const ctx = await approvedFixture();
    await ctx.registry.connect(ctx.institutionAdmin).authorizeIssuer(ctx.id, ctx.issuer.address);
    return ctx;
  }

  it("1. platform admin can register", async function () {
    const { registry, institutionAdmin } = await loadFixture(deployFixture);

    await expect(registry.registerInstitution(NAME, CID, institutionAdmin.address))
      .to.emit(registry, "InstitutionRegistered")
      .withArgs(1n, NAME, CID, institutionAdmin.address);

    const inst = await registry.getInstitution(1n);
    expect(inst.id).to.equal(1n);
    expect(inst.name).to.equal(NAME);
    expect(inst.admin).to.equal(institutionAdmin.address);
    expect(inst.status).to.equal(Status.Pending);
  });

  it("2. a stranger cannot register", async function () {
    const { registry, institutionAdmin, stranger } = await loadFixture(deployFixture);

    await expect(registry.connect(stranger).registerInstitution(NAME, CID, institutionAdmin.address))
      .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount")
      .withArgs(stranger.address, ethers.ZeroHash);
    await expect(registry.getInstitution(1n))
      .to.be.revertedWithCustomError(registry, "UnknownInstitution")
      .withArgs(1n);
  });

  it("3. platform admin can approve", async function () {
    const { registry, platformAdmin, id } = await loadFixture(registeredFixture);

    await expect(registry.approveInstitution(id))
      .to.emit(registry, "InstitutionApproved")
      .withArgs(id, platformAdmin.address);
    expect((await registry.getInstitution(id)).status).to.equal(Status.Approved);
  });

  it("4. the institution admin cannot approve", async function () {
    const { registry, institutionAdmin, id } = await loadFixture(registeredFixture);

    await expect(registry.connect(institutionAdmin).approveInstitution(id))
      .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount")
      .withArgs(institutionAdmin.address, ethers.ZeroHash);
    expect((await registry.getInstitution(id)).status).to.equal(Status.Pending);
  });

  it("5. authorize succeeds only after approval", async function () {
    const { registry, institutionAdmin, issuer, id } = await loadFixture(approvedFixture);

    await expect(registry.connect(institutionAdmin).authorizeIssuer(id, issuer.address))
      .to.emit(registry, "IssuerAuthorized")
      .withArgs(id, issuer.address, institutionAdmin.address);
    expect(await registry.isAuthorizedIssuer(issuer.address)).to.equal(true);
    expect(await registry.getIssuerInstitution(issuer.address)).to.equal(id);
  });

  it("6. authorize before approval reverts", async function () {
    const { registry, institutionAdmin, issuer, id } = await loadFixture(registeredFixture);

    await expect(registry.connect(institutionAdmin).authorizeIssuer(id, issuer.address))
      .to.be.revertedWithCustomError(registry, "InvalidStatus")
      .withArgs(id, Status.Pending);
    expect(await registry.isAuthorizedIssuer(issuer.address)).to.equal(false);
  });

  it("7. a stranger cannot authorize", async function () {
    const { registry, issuer, stranger, id } = await loadFixture(approvedFixture);

    await expect(registry.connect(stranger).authorizeIssuer(id, issuer.address))
      .to.be.revertedWithCustomError(registry, "NotPlatformOrInstitutionAdmin")
      .withArgs(id, stranger.address);
    expect(await registry.isAuthorizedIssuer(issuer.address)).to.equal(false);
  });

  it("8. revokeIssuer makes isAuthorizedIssuer false", async function () {
    const { registry, institutionAdmin, issuer, id } = await loadFixture(withIssuerFixture);

    await expect(registry.connect(institutionAdmin).revokeIssuer(id, issuer.address))
      .to.emit(registry, "IssuerRevoked")
      .withArgs(id, issuer.address, institutionAdmin.address);
    expect(await registry.isAuthorizedIssuer(issuer.address)).to.equal(false);
    await expect(registry.getIssuerInstitution(issuer.address))
      .to.be.revertedWithCustomError(registry, "UnknownIssuer")
      .withArgs(issuer.address);
  });

  it("9. suspendInstitution makes isAuthorizedIssuer false", async function () {
    const { registry, platformAdmin, issuer, id } = await loadFixture(withIssuerFixture);

    await expect(registry.suspendInstitution(id))
      .to.emit(registry, "InstitutionSuspended")
      .withArgs(id, platformAdmin.address);
    expect((await registry.getInstitution(id)).status).to.equal(Status.Suspended);
    expect(await registry.isAuthorizedIssuer(issuer.address)).to.equal(false);
    // The issuer record is kept.
    expect(await registry.getIssuerInstitution(issuer.address)).to.equal(id);
  });

  it("10. reinstateInstitution restores it", async function () {
    const { registry, platformAdmin, issuer, id } = await loadFixture(withIssuerFixture);
    await registry.suspendInstitution(id);

    await expect(registry.reinstateInstitution(id))
      .to.emit(registry, "InstitutionReinstated")
      .withArgs(id, platformAdmin.address);
    expect((await registry.getInstitution(id)).status).to.equal(Status.Approved);
    expect(await registry.isAuthorizedIssuer(issuer.address)).to.equal(true);
  });

  it("11. closeInstitution is terminal and later authorize reverts", async function () {
    const { registry, platformAdmin, institutionAdmin, issuer, stranger, id } =
      await loadFixture(withIssuerFixture);

    await expect(registry.closeInstitution(id))
      .to.emit(registry, "InstitutionClosed")
      .withArgs(id, platformAdmin.address);
    expect((await registry.getInstitution(id)).status).to.equal(Status.Closed);
    expect(await registry.isAuthorizedIssuer(issuer.address)).to.equal(false);
    expect(await registry.getIssuerInstitution(issuer.address)).to.equal(id);

    await expect(registry.connect(institutionAdmin).authorizeIssuer(id, stranger.address))
      .to.be.revertedWithCustomError(registry, "InvalidStatus")
      .withArgs(id, Status.Closed);
    await expect(registry.approveInstitution(id)).to.be.revertedWithCustomError(registry, "InvalidStatus");
    await expect(registry.reinstateInstitution(id)).to.be.revertedWithCustomError(registry, "InvalidStatus");
    await expect(registry.closeInstitution(id)).to.be.revertedWithCustomError(registry, "InvalidStatus");
  });

  it("12. after transferInstitutionAdmin the old admin cannot authorize", async function () {
    const { registry, institutionAdmin, newAdmin, issuer, id } = await loadFixture(approvedFixture);

    await expect(registry.connect(institutionAdmin).transferInstitutionAdmin(id, newAdmin.address))
      .to.emit(registry, "InstitutionAdminTransferred")
      .withArgs(id, institutionAdmin.address, newAdmin.address);
    expect((await registry.getInstitution(id)).admin).to.equal(newAdmin.address);

    await expect(registry.connect(institutionAdmin).authorizeIssuer(id, issuer.address))
      .to.be.revertedWithCustomError(registry, "NotPlatformOrInstitutionAdmin")
      .withArgs(id, institutionAdmin.address);

    await expect(registry.connect(newAdmin).authorizeIssuer(id, issuer.address))
      .to.emit(registry, "IssuerAuthorized")
      .withArgs(id, issuer.address, newAdmin.address);
  });

  // ---------------------------------------------------------------------
  // DID, seal keys and verifiers
  // ---------------------------------------------------------------------

  const DID = "did:web:uni-demo.test";
  const KEY_ID = "seal-2026-1";
  // A fictional compressed P-256 point: prefix 0x02 followed by 32 bytes.
  const SEAL_KEY = "0x02" + "ab".repeat(32);

  it("13. platform admin sets a unique DID and idOfDid returns the id", async function () {
    const { registry, id } = await loadFixture(registeredFixture);

    expect(await registry.idOfDid(DID)).to.equal(0n);
    await expect(registry.setInstitutionDid(id, DID)).to.emit(registry, "InstitutionDidSet").withArgs(id, DID);
    expect(await registry.idOfDid(DID)).to.equal(id);
    expect(await registry.getInstitutionDid(id)).to.equal(DID);
  });

  it("14. a second institution cannot reuse the DID", async function () {
    const { registry, institutionAdmin, stranger, id } = await loadFixture(registeredFixture);
    await registry.setInstitutionDid(id, DID);
    await registry.registerInstitution("Kolegji Fiktiv", CID, institutionAdmin.address);

    await expect(registry.setInstitutionDid(2n, DID))
      .to.be.revertedWithCustomError(registry, "DidAlreadyRegistered")
      .withArgs(DID);
    await expect(registry.setInstitutionDid(2n, "")).to.be.revertedWithCustomError(registry, "EmptyValue");
    await expect(registry.connect(stranger).setInstitutionDid(2n, "did:web:other.test"))
      .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
  });

  it("15. addSealKey stores the key and emits SealKeyAdded", async function () {
    const { registry, id } = await loadFixture(approvedFixture);

    await expect(registry.addSealKey(id, KEY_ID, SEAL_KEY))
      .to.emit(registry, "SealKeyAdded")
      .withArgs(id, KEY_ID, SEAL_KEY);

    const key = await registry.getSealKey(id, KEY_ID);
    expect(key.publicKey).to.equal(SEAL_KEY);
    expect(key.addedAt).to.be.greaterThan(0n);
    expect(key.revokedAt).to.equal(0n);
    expect((await registry.getSealKey(id, "unknown-key")).addedAt).to.equal(0n);

    await expect(registry.addSealKey(id, KEY_ID, SEAL_KEY))
      .to.be.revertedWithCustomError(registry, "SealKeyExists")
      .withArgs(id, KEY_ID);
  });

  it("16. addSealKey rejects a 32-byte or wrongly prefixed key", async function () {
    const { registry, id } = await loadFixture(approvedFixture);

    await expect(registry.addSealKey(id, KEY_ID, "0x" + "ab".repeat(32)))
      .to.be.revertedWithCustomError(registry, "InvalidPublicKey");
    await expect(registry.addSealKey(id, KEY_ID, "0x04" + "ab".repeat(32)))
      .to.be.revertedWithCustomError(registry, "InvalidPublicKey");
    await expect(registry.addSealKey(id, "", SEAL_KEY)).to.be.revertedWithCustomError(registry, "EmptyValue");

    const { registry: fresh, id: pendingId } = await loadFixture(registeredFixture);
    await expect(fresh.addSealKey(pendingId, KEY_ID, SEAL_KEY))
      .to.be.revertedWithCustomError(fresh, "InvalidStatus")
      .withArgs(pendingId, Status.Pending);
  });

  it("17. a stranger cannot add a seal key", async function () {
    const { registry, institutionAdmin, stranger, id } = await loadFixture(approvedFixture);

    await expect(registry.connect(stranger).addSealKey(id, KEY_ID, SEAL_KEY))
      .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    await expect(registry.connect(institutionAdmin).addSealKey(id, KEY_ID, SEAL_KEY))
      .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
  });

  it("18. revokeSealKey sets revokedAt and keeps the key readable", async function () {
    const { registry, id } = await loadFixture(approvedFixture);
    await registry.addSealKey(id, KEY_ID, SEAL_KEY);

    await expect(registry.revokeSealKey(id, KEY_ID)).to.emit(registry, "SealKeyRevoked").withArgs(id, KEY_ID);
    const key = await registry.getSealKey(id, KEY_ID);
    expect(key.publicKey).to.equal(SEAL_KEY);
    expect(key.revokedAt).to.be.greaterThanOrEqual(key.addedAt);
    expect(key.revokedAt).to.be.greaterThan(0n);

    // A second revoke keeps the first time and emits nothing.
    await expect(registry.revokeSealKey(id, KEY_ID)).to.not.emit(registry, "SealKeyRevoked");
    expect((await registry.getSealKey(id, KEY_ID)).revokedAt).to.equal(key.revokedAt);

    await expect(registry.revokeSealKey(id, "unknown-key"))
      .to.be.revertedWithCustomError(registry, "UnknownSealKey")
      .withArgs(id, "unknown-key");
  });

  it("19. activeInstitutionOf returns 0 after suspendInstitution", async function () {
    const { registry, issuer, stranger, id } = await loadFixture(withIssuerFixture);

    expect(await registry.activeInstitutionOf(issuer.address)).to.equal(id);
    expect(await registry.activeInstitutionOf(stranger.address)).to.equal(0n);

    await registry.suspendInstitution(id);
    expect(await registry.activeInstitutionOf(issuer.address)).to.equal(0n);

    await registry.reinstateInstitution(id);
    expect(await registry.activeInstitutionOf(issuer.address)).to.equal(id);
  });

  it("20. only platform admin can authorize a verifier, and isVerifier reflects revoke", async function () {
    const { registry, platformAdmin, institutionAdmin, stranger } = await loadFixture(approvedFixture);

    await expect(registry.connect(institutionAdmin).authorizeVerifier(stranger.address))
      .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    expect(await registry.isVerifier(stranger.address)).to.equal(false);

    await expect(registry.authorizeVerifier(stranger.address))
      .to.emit(registry, "VerifierAuthorized")
      .withArgs(stranger.address, platformAdmin.address);
    expect(await registry.isVerifier(stranger.address)).to.equal(true);
    await expect(registry.authorizeVerifier(stranger.address))
      .to.be.revertedWithCustomError(registry, "VerifierAlreadyAuthorized");

    await expect(registry.revokeVerifier(stranger.address))
      .to.emit(registry, "VerifierRevoked")
      .withArgs(stranger.address, platformAdmin.address);
    expect(await registry.isVerifier(stranger.address)).to.equal(false);
    await expect(registry.revokeVerifier(stranger.address))
      .to.be.revertedWithCustomError(registry, "NotAVerifier");
  });
});
