// Access-control integration tests across the real InstitutionRegistry and CredentialRegistry.
// Owner: Rinor. Fictional data only.
import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";

const InstitutionStatus = { Approved: 2n, Suspended: 3n };
const CredentialStatus = { Issued: 1n };

const DID = "did:web:uni-demo.test";
const SEAL_KEY_ID = "seal-2026-1";
// A valid-looking 33-byte compressed P-256 key (0x02 || x). Fictional.
const SEAL_KEY = "0x02" + "ab".repeat(32);
const TITLE = "Bachelor në Shkenca Kompjuterike";
const STUDENT_ID_HASH = ethers.keccak256(ethers.toUtf8Bytes("demo-salt-A001|A001"));
const DOC_HASH_1 = ethers.sha256(ethers.toUtf8Bytes('{"id":"urn:uuid:demo-diploma-1"}'));
const DOC_HASH_2 = ethers.sha256(ethers.toUtf8Bytes('{"id":"urn:uuid:demo-diploma-2"}'));
const IPFS_CID = "local-demo-pdf-1";

describe("Integration: access control", function () {
  async function consortiumFixture() {
    const [platformAdmin, uniAdmin, issuer] = await ethers.getSigners();

    const institutions = await ethers.deployContract("InstitutionRegistry");
    await institutions.registerInstitution("Universiteti Demo i Prishtinës", "demo-metadata", uniAdmin.address);
    const uniId = 1n;
    await institutions.approveInstitution(uniId);
    await institutions.setInstitutionDid(uniId, DID);
    await institutions.addSealKey(uniId, SEAL_KEY_ID, SEAL_KEY);
    await institutions.connect(uniAdmin).authorizeIssuer(uniId, issuer.address);

    const credentials = await ethers.deployContract("CredentialRegistry", [await institutions.getAddress()]);
    return { institutions, credentials, platformAdmin, uniAdmin, issuer, uniId };
  }

  async function issuedThenSuspendedFixture() {
    const ctx = await consortiumFixture();
    await ctx.credentials.connect(ctx.issuer).issueCredential(ctx.uniId, STUDENT_ID_HASH, TITLE, DOC_HASH_1, IPFS_CID, 0);
    await ctx.institutions.connect(ctx.platformAdmin).suspendInstitution(ctx.uniId);
    return { ...ctx, credentialId: 1n };
  }

  it("1. an authorized issuer of an approved institution can issue", async function () {
    const { institutions, credentials, issuer, uniId } = await loadFixture(consortiumFixture);

    expect((await institutions.getInstitution(uniId)).status).to.equal(InstitutionStatus.Approved);
    expect(await institutions.isAuthorizedIssuer(issuer.address)).to.equal(true);
    expect(await institutions.activeInstitutionOf(issuer.address)).to.equal(uniId);

    await expect(credentials.connect(issuer).issueCredential(uniId, STUDENT_ID_HASH, TITLE, DOC_HASH_1, IPFS_CID, 0))
      .to.emit(credentials, "CredentialIssued")
      .withArgs(1n, uniId, issuer.address, STUDENT_ID_HASH, TITLE, DOC_HASH_1, IPFS_CID, 0n);
  });

  it("2. after suspendInstitution the issuer is blocked and issueCredential reverts", async function () {
    const { institutions, credentials, issuer, uniId } = await loadFixture(issuedThenSuspendedFixture);

    expect((await institutions.getInstitution(uniId)).status).to.equal(InstitutionStatus.Suspended);
    expect(await institutions.isAuthorizedIssuer(issuer.address)).to.equal(false);
    expect(await institutions.activeInstitutionOf(issuer.address)).to.equal(0n);

    await expect(credentials.connect(issuer).issueCredential(uniId, STUDENT_ID_HASH, TITLE, DOC_HASH_2, IPFS_CID, 0))
      .to.be.revertedWithCustomError(credentials, "NotAuthorizedIssuer")
      .withArgs(issuer.address);
    expect(await credentials.totalIssued()).to.equal(1n);
  });

  it("3. a credential issued before the suspension can still be read", async function () {
    const { credentials, issuer, uniId, credentialId } = await loadFixture(issuedThenSuspendedFixture);

    const c = await credentials.getCredential(credentialId);
    expect(c.id).to.equal(credentialId);
    expect(c.institutionId).to.equal(uniId);
    expect(c.issuer).to.equal(issuer.address);
    expect(c.docHash).to.equal(DOC_HASH_1);
    expect(c.status).to.equal(CredentialStatus.Issued);
    expect(c.revokedAt).to.equal(0n);

    expect(await credentials.getByDocHash(DOC_HASH_1)).to.equal(credentialId);
  });

  it("4. after revokeSealKey the key stays readable with revokedAt set", async function () {
    const { institutions, platformAdmin, uniId } = await loadFixture(issuedThenSuspendedFixture);

    const before = await institutions.getSealKey(uniId, SEAL_KEY_ID);
    expect(before.revokedAt).to.equal(0n);

    await expect(institutions.connect(platformAdmin).revokeSealKey(uniId, SEAL_KEY_ID))
      .to.emit(institutions, "SealKeyRevoked")
      .withArgs(uniId, SEAL_KEY_ID);

    const after = await institutions.getSealKey(uniId, SEAL_KEY_ID);
    expect(after.publicKey).to.equal(SEAL_KEY);
    expect(after.addedAt).to.equal(before.addedAt);
    expect(after.revokedAt).to.be.greaterThan(0n);
    expect(after.revokedAt).to.be.at.least(after.addedAt);
    // The DID still resolves to the same institution, so old diplomas can be checked against this key.
    expect(await institutions.idOfDid(DID)).to.equal(uniId);
  });
});
