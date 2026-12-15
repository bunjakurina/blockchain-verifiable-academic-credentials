import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";

const UP_DID = "did:web:uni-pr.edu";
const UP_NAME = "Universiteti i Prishtinës “Hasan Prishtina”";
const digest = (label: string) => ethers.sha256(ethers.toUtf8Bytes(label));
const text32 = (s: string) => ethers.encodeBytes32String(s);
const Status = { None: 0n, Active: 1n, Revoked: 2n };

async function deployFixture() {
  const [governor, upIssuer, upIssuer2, otherIssuer, stranger] = await ethers.getSigners();
  const institutions = await ethers.deployContract("InstitutionRegistry", [governor.address]);
  const diplomas = await ethers.deployContract("DiplomaRegistry", [await institutions.getAddress()]);
  await institutions.addInstitution(UP_DID, UP_NAME);
  await institutions.addIssuer(1, upIssuer.address);
  await institutions.addInstitution("did:web:uni-prizren.com", "Universiteti i Prizrenit");
  await institutions.addIssuer(2, otherIssuer.address);
  return { institutions, diplomas, governor, upIssuer, upIssuer2, otherIssuer, stranger };
}

describe("InstitutionRegistry", () => {
  it("registers institutions with unique DIDs", async () => {
    const { institutions } = await loadFixture(deployFixture);
    const up = await institutions.getInstitution(1);
    expect(up.did).to.equal(UP_DID);
    expect(up.name).to.equal(UP_NAME);
    expect(up.active).to.equal(true);
    expect(await institutions.idOfDid(UP_DID)).to.equal(1n);
    await expect(institutions.addInstitution(UP_DID, "Kopje"))
      .to.be.revertedWithCustomError(institutions, "DidAlreadyRegistered");
  });

  it("lets only governors change the list", async () => {
    const { institutions, stranger } = await loadFixture(deployFixture);
    await expect(institutions.connect(stranger).addInstitution("did:web:x.org", "X"))
      .to.be.revertedWithCustomError(institutions, "AccessControlUnauthorizedAccount");
    await expect(institutions.connect(stranger).addIssuer(1, stranger.address))
      .to.be.revertedWithCustomError(institutions, "AccessControlUnauthorizedAccount");
  });

  it("maps each issuer account to one institution", async () => {
    const { institutions, upIssuer } = await loadFixture(deployFixture);
    expect(await institutions.activeInstitutionOf(upIssuer.address)).to.equal(1n);
    await expect(institutions.addIssuer(2, upIssuer.address))
      .to.be.revertedWithCustomError(institutions, "IssuerAlreadyAssigned");
    await institutions.setInstitutionActive(1, false);
    expect(await institutions.activeInstitutionOf(upIssuer.address)).to.equal(0n);
    expect(await institutions.institutionOf(upIssuer.address)).to.equal(1n);
  });

  it("publishes seal keys and keeps their history", async () => {
    const { institutions, stranger } = await loadFixture(deployFixture);
    const key = "0x02" + "11".repeat(32);
    await expect(institutions.addSealKey(1, "seal-2026-1", key))
      .to.emit(institutions, "SealKeyAdded").withArgs(1n, "seal-2026-1", key);
    let k = await institutions.getSealKey(1, "seal-2026-1");
    expect(k.publicKey).to.equal(key);
    expect(k.addedAt).to.be.greaterThan(0n);
    expect(k.revokedAt).to.equal(0n);
    await expect(institutions.addSealKey(1, "seal-2026-1", key))
      .to.be.revertedWithCustomError(institutions, "SealKeyExists");
    await expect(institutions.addSealKey(1, "seal-bad", "0x04" + "11".repeat(32)))
      .to.be.revertedWithCustomError(institutions, "InvalidPublicKey");
    await expect(institutions.addSealKey(1, "seal-short", "0x02" + "11".repeat(31)))
      .to.be.revertedWithCustomError(institutions, "InvalidPublicKey");
    await expect(institutions.connect(stranger).addSealKey(1, "seal-x", key))
      .to.be.revertedWithCustomError(institutions, "AccessControlUnauthorizedAccount");
    expect((await institutions.getSealKey(2, "seal-2026-1")).addedAt).to.equal(0n);
    await expect(institutions.revokeSealKey(1, "seal-2026-1")).to.emit(institutions, "SealKeyRevoked");
    k = await institutions.getSealKey(1, "seal-2026-1");
    expect(k.revokedAt).to.be.greaterThanOrEqual(k.addedAt);
    expect(k.publicKey).to.equal(key);
    await expect(institutions.revokeSealKey(1, "nope"))
      .to.be.revertedWithCustomError(institutions, "UnknownSealKey");
  });

  it("rejects unknown institutions", async () => {
    const { institutions, stranger } = await loadFixture(deployFixture);
    await expect(institutions.getInstitution(9)).to.be.revertedWithCustomError(institutions, "UnknownInstitution");
    await expect(institutions.addIssuer(0, stranger.address)).to.be.revertedWithCustomError(institutions, "UnknownInstitution");
  });

  it("refuses a zero admin and empty values", async () => {
    const { institutions } = await loadFixture(deployFixture);
    const factory = await ethers.getContractFactory("InstitutionRegistry");
    await expect(factory.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(institutions, "EmptyValue");
    await expect(institutions.addInstitution("", "Pa DID")).to.be.revertedWithCustomError(institutions, "EmptyValue");
    await expect(institutions.addInstitution("did:web:x.org", "")).to.be.revertedWithCustomError(institutions, "EmptyValue");
    await expect(institutions.addIssuer(1, ethers.ZeroAddress)).to.be.revertedWithCustomError(institutions, "EmptyValue");
    await expect(institutions.addSealKey(1, "", "0x02" + "11".repeat(32))).to.be.revertedWithCustomError(institutions, "EmptyValue");
  });

  it("lets only governors suspend and reinstate an institution", async () => {
    const { institutions, diplomas, upIssuer, stranger } = await loadFixture(deployFixture);
    await expect(institutions.connect(stranger).setInstitutionActive(1, false))
      .to.be.revertedWithCustomError(institutions, "AccessControlUnauthorizedAccount");
    await expect(institutions.setInstitutionActive(7, false)).to.be.revertedWithCustomError(institutions, "UnknownInstitution");
    await expect(institutions.setInstitutionActive(1, false)).to.emit(institutions, "InstitutionStatusChanged").withArgs(1n, false);
    expect((await institutions.getInstitution(1)).active).to.equal(false);
    await expect(institutions.setInstitutionActive(1, true)).to.emit(institutions, "InstitutionStatusChanged").withArgs(1n, true);
    await expect(diplomas.connect(upIssuer).issue(digest("after reinstatement"))).to.emit(diplomas, "DiplomaIssued");
  });

  it("lets only governors remove issuer accounts", async () => {
    const { institutions, upIssuer, stranger } = await loadFixture(deployFixture);
    await expect(institutions.connect(stranger).removeIssuer(upIssuer.address))
      .to.be.revertedWithCustomError(institutions, "AccessControlUnauthorizedAccount");
    await expect(institutions.connect(upIssuer).removeIssuer(upIssuer.address))
      .to.be.revertedWithCustomError(institutions, "AccessControlUnauthorizedAccount");
    await expect(institutions.removeIssuer(stranger.address))
      .to.be.revertedWithCustomError(institutions, "NotAnIssuer").withArgs(stranger.address);
    await expect(institutions.removeIssuer(upIssuer.address)).to.emit(institutions, "IssuerRemoved").withArgs(1n, upIssuer.address);
    expect(await institutions.institutionOf(upIssuer.address)).to.equal(0n);
  });

  it("lets only governors revoke seal keys, once", async () => {
    const { institutions, upIssuer } = await loadFixture(deployFixture);
    await institutions.addSealKey(1, "seal-2026-1", "0x03" + "22".repeat(32));
    await expect(institutions.connect(upIssuer).revokeSealKey(1, "seal-2026-1"))
      .to.be.revertedWithCustomError(institutions, "AccessControlUnauthorizedAccount");
    await expect(institutions.revokeSealKey(1, "seal-2026-1")).to.emit(institutions, "SealKeyRevoked");
    const first = (await institutions.getSealKey(1, "seal-2026-1")).revokedAt;
    await expect(institutions.revokeSealKey(1, "seal-2026-1")).not.to.emit(institutions, "SealKeyRevoked");
    expect((await institutions.getSealKey(1, "seal-2026-1")).revokedAt).to.equal(first);
  });

  it("lets only the admin appoint another governor", async () => {
    const { institutions, governor, stranger, upIssuer } = await loadFixture(deployFixture);
    const role = await institutions.GOVERNOR_ROLE();
    await expect(institutions.connect(stranger).grantRole(role, stranger.address))
      .to.be.revertedWithCustomError(institutions, "AccessControlUnauthorizedAccount");
    await institutions.connect(governor).grantRole(role, upIssuer.address);
    await expect(institutions.connect(upIssuer).addInstitution("did:web:aka.rks-gov.net", "AKA"))
      .to.emit(institutions, "InstitutionAdded").withArgs(3n, "did:web:aka.rks-gov.net", "AKA");
    await institutions.connect(governor).revokeRole(role, upIssuer.address);
    await expect(institutions.connect(upIssuer).addInstitution("did:web:y.org", "Y"))
      .to.be.revertedWithCustomError(institutions, "AccessControlUnauthorizedAccount");
  });
});

describe("DiplomaRegistry", () => {
  it("records an issued diploma without personal data", async () => {
    const { diplomas, upIssuer } = await loadFixture(deployFixture);
    const d = digest("vc-1");
    await expect(diplomas.connect(upIssuer).issue(d))
      .to.emit(diplomas, "DiplomaIssued").withArgs(d, 1n, upIssuer.address);
    const r = await diplomas.getRecord(d);
    expect(r.status).to.equal(Status.Active);
    expect(r.institutionId).to.equal(1n);
    expect(r.issuer).to.equal(upIssuer.address);
    expect(r.issuedAt).to.be.greaterThan(0n);
    expect(await diplomas.totalIssued()).to.equal(1n);
  });

  it("returns an empty record for an unknown digest", async () => {
    const { diplomas } = await loadFixture(deployFixture);
    const r = await diplomas.getRecord(digest("never issued"));
    expect(r.status).to.equal(Status.None);
    expect(r.issuer).to.equal(ethers.ZeroAddress);
  });

  it("refuses accounts that are not active issuers", async () => {
    const { diplomas, institutions, stranger, upIssuer } = await loadFixture(deployFixture);
    await expect(diplomas.connect(stranger).issue(digest("x")))
      .to.be.revertedWithCustomError(diplomas, "NotAnActiveIssuer").withArgs(stranger.address);
    await institutions.setInstitutionActive(1, false);
    await expect(diplomas.connect(upIssuer).issue(digest("y")))
      .to.be.revertedWithCustomError(diplomas, "NotAnActiveIssuer");
  });

  it("refuses duplicates and empty digests", async () => {
    const { diplomas, upIssuer, otherIssuer } = await loadFixture(deployFixture);
    const d = digest("vc-dup");
    await diplomas.connect(upIssuer).issue(d);
    await expect(diplomas.connect(upIssuer).issue(d)).to.be.revertedWithCustomError(diplomas, "AlreadyRecorded");
    await expect(diplomas.connect(otherIssuer).issue(d)).to.be.revertedWithCustomError(diplomas, "AlreadyRecorded");
    await expect(diplomas.connect(upIssuer).issue(ethers.ZeroHash)).to.be.revertedWithCustomError(diplomas, "EmptyDigest");
  });

  it("issues a batch in one transaction", async () => {
    const { diplomas, upIssuer } = await loadFixture(deployFixture);
    const batch = ["a", "b", "c"].map(digest);
    await diplomas.connect(upIssuer).issueBatch(batch);
    for (const d of batch) expect((await diplomas.getRecord(d)).status).to.equal(Status.Active);
    expect(await diplomas.totalIssued()).to.equal(3n);
  });

  it("revokes with a reason, only within the same institution", async () => {
    const { diplomas, upIssuer, otherIssuer } = await loadFixture(deployFixture);
    const d = digest("vc-rev");
    const replacement = digest("vc-rev-corrected");
    await diplomas.connect(upIssuer).issue(d);
    await expect(diplomas.connect(otherIssuer).revoke(d, text32("senate-decision"), ethers.ZeroHash))
      .to.be.revertedWithCustomError(diplomas, "WrongInstitution");
    await expect(diplomas.connect(upIssuer).revoke(d, text32("data-error"), replacement))
      .to.emit(diplomas, "DiplomaRevoked").withArgs(d, 1n, text32("data-error"), replacement);
    const r = await diplomas.getRecord(d);
    expect(r.status).to.equal(Status.Revoked);
    expect(ethers.decodeBytes32String(r.reason)).to.equal("data-error");
    expect(r.replacedBy).to.equal(replacement);
    expect(r.revokedAt).to.be.greaterThanOrEqual(r.issuedAt);
    await expect(diplomas.connect(upIssuer).revoke(d, text32("again"), ethers.ZeroHash))
      .to.be.revertedWithCustomError(diplomas, "AlreadyRevoked");
    await expect(diplomas.connect(upIssuer).revoke(digest("nope"), text32("x"), ethers.ZeroHash))
      .to.be.revertedWithCustomError(diplomas, "UnknownDiploma");
  });

  it("keeps old diplomas manageable after a key rotation", async () => {
    const { diplomas, institutions, upIssuer, upIssuer2 } = await loadFixture(deployFixture);
    const d = digest("vc-old-key");
    await diplomas.connect(upIssuer).issue(d);
    await institutions.removeIssuer(upIssuer.address);
    await institutions.addIssuer(1, upIssuer2.address);
    await expect(diplomas.connect(upIssuer).issue(digest("after removal")))
      .to.be.revertedWithCustomError(diplomas, "NotAnActiveIssuer");
    expect((await diplomas.getRecord(d)).status).to.equal(Status.Active);
    await diplomas.connect(upIssuer2).revoke(d, text32("senate-decision"), ethers.ZeroHash);
    expect((await diplomas.getRecord(d)).status).to.equal(Status.Revoked);
  });

  it("refuses a zero institution registry", async () => {
    const { diplomas } = await loadFixture(deployFixture);
    const factory = await ethers.getContractFactory("DiplomaRegistry");
    await expect(factory.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(diplomas, "NotAnActiveIssuer");
  });

  it("refuses revocation by accounts that are not issuers", async () => {
    const { diplomas, governor, stranger, upIssuer } = await loadFixture(deployFixture);
    const d = digest("vc-guarded");
    await diplomas.connect(upIssuer).issue(d);
    await expect(diplomas.connect(stranger).revoke(d, text32("fraud"), ethers.ZeroHash))
      .to.be.revertedWithCustomError(diplomas, "NotAnActiveIssuer").withArgs(stranger.address);
    // the governor manages the consortium list but cannot touch diplomas
    await expect(diplomas.connect(governor).revoke(d, text32("fraud"), ethers.ZeroHash))
      .to.be.revertedWithCustomError(diplomas, "NotAnActiveIssuer").withArgs(governor.address);
    await expect(diplomas.connect(governor).issue(digest("by governor")))
      .to.be.revertedWithCustomError(diplomas, "NotAnActiveIssuer");
    expect((await diplomas.getRecord(d)).status).to.equal(Status.Active);
  });

  it("stops a suspended institution from revoking", async () => {
    const { diplomas, institutions, upIssuer } = await loadFixture(deployFixture);
    const d = digest("vc-suspended");
    await diplomas.connect(upIssuer).issue(d);
    await institutions.setInstitutionActive(1, false);
    await expect(diplomas.connect(upIssuer).revoke(d, text32("data-error"), ethers.ZeroHash))
      .to.be.revertedWithCustomError(diplomas, "NotAnActiveIssuer");
    expect((await diplomas.getRecord(d)).status).to.equal(Status.Active);
  });

  it("refuses a whole batch from a stranger or with a duplicate inside", async () => {
    const { diplomas, upIssuer, stranger } = await loadFixture(deployFixture);
    await expect(diplomas.connect(stranger).issueBatch([digest("s1")]))
      .to.be.revertedWithCustomError(diplomas, "NotAnActiveIssuer");
    const batch = [digest("b1"), digest("b2"), digest("b1")];
    await expect(diplomas.connect(upIssuer).issueBatch(batch)).to.be.revertedWithCustomError(diplomas, "AlreadyRecorded");
    expect((await diplomas.getRecord(digest("b1"))).status).to.equal(Status.None);
    expect(await diplomas.totalIssued()).to.equal(0n);
  });

  it("keeps the issuance data when revoking and counts revocations", async () => {
    const { diplomas, upIssuer } = await loadFixture(deployFixture);
    const ds = ["r1", "r2", "r3"].map(digest);
    await diplomas.connect(upIssuer).issueBatch(ds);
    const before = await diplomas.getRecord(ds[0]);
    await diplomas.connect(upIssuer).revoke(ds[0], text32("replaced"), ds[2]);
    await diplomas.connect(upIssuer).revoke(ds[1], text32("fraud"), ethers.ZeroHash);
    const after = await diplomas.getRecord(ds[0]);
    expect(after.issuer).to.equal(before.issuer);
    expect(after.issuedAt).to.equal(before.issuedAt);
    expect(after.institutionId).to.equal(before.institutionId);
    expect(await diplomas.totalIssued()).to.equal(3n);
    expect(await diplomas.totalRevoked()).to.equal(2n);
    expect((await diplomas.getRecord(ds[2])).status).to.equal(Status.Active);
  });

  it("gives a changed document a different digest that is not on chain", async () => {
    const { diplomas, upIssuer } = await loadFixture(deployFixture);
    const original = ethers.toUtf8Bytes('{"name":"Arta Krasniqi","grade":8.7}');
    const tampered = ethers.toUtf8Bytes('{"name":"Arta Krasniqi","grade":9.7}');
    await diplomas.connect(upIssuer).issue(ethers.sha256(original));
    expect(ethers.sha256(tampered)).to.not.equal(ethers.sha256(original));
    expect((await diplomas.getRecord(ethers.sha256(original))).status).to.equal(Status.Active);
    expect((await diplomas.getRecord(ethers.sha256(tampered))).status).to.equal(Status.None);
  });
});
