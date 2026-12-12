// Contract ABIs (human-readable, only what readers need) and typed read helpers. Owner: Rinor.
// Runs in the browser (the verifier) and in Node (the backend).

import { Contract, JsonRpcProvider, Network, type ContractRunner } from "ethers";

export const INSTITUTION_REGISTRY_ABI = [
  "function getInstitution(uint256 institutionId) view returns (tuple(uint256 id, string name, string metadataCid, address admin, uint8 status, uint64 registeredAt))",
  "function getInstitutionDid(uint256 institutionId) view returns (string)",
  "function idOfDid(string did) view returns (uint256)",
  "function getSealKey(uint256 institutionId, string keyId) view returns (tuple(bytes publicKey, uint64 addedAt, uint64 revokedAt))",
  "function isAuthorizedIssuer(address issuer) view returns (bool)",
  "function activeInstitutionOf(address issuer) view returns (uint256)",
  "function getIssuerInstitution(address issuer) view returns (uint256)",
  "function isVerifier(address account) view returns (bool)",
  "event InstitutionRegistered(uint256 indexed institutionId, string name, string metadataCid, address indexed admin)",
  "event InstitutionSuspended(uint256 indexed institutionId, address indexed by)",
  "event InstitutionReinstated(uint256 indexed institutionId, address indexed by)",
  "event InstitutionDidSet(uint256 indexed institutionId, string did)",
  "event SealKeyAdded(uint256 indexed institutionId, string keyId, bytes publicKey)",
  "event SealKeyRevoked(uint256 indexed institutionId, string keyId)",
  "error UnknownInstitution(uint256 institutionId)",
] as const;

export const CREDENTIAL_REGISTRY_ABI = [
  "function issueCredential(uint256 institutionId, bytes32 studentIdHash, string title, bytes32 docHash, string ipfsCid, uint64 expiresAt) returns (uint256)",
  "function revokeCredential(uint256 id, string revokeReason)",
  "function getCredential(uint256 id) view returns (tuple(uint256 id, uint256 institutionId, bytes32 studentIdHash, string title, bytes32 docHash, string ipfsCid, uint8 status, uint64 issuedAt, uint64 expiresAt, address issuer, uint64 revokedAt, string revokeReason))",
  "function getByDocHash(bytes32 docHash) view returns (uint256)",
  "function computeStatus(uint256 id) view returns (uint8)",
  "function getCredentialInstitution(uint256 id) view returns (uint256 institutionId, address issuer)",
  "function totalIssued() view returns (uint256)",
  "function totalRevoked() view returns (uint256)",
  "event CredentialIssued(uint256 indexed id, uint256 indexed institutionId, address indexed issuer, bytes32 studentIdHash, string title, bytes32 docHash, string ipfsCid, uint64 expiresAt)",
  "event CredentialRevoked(uint256 indexed id, address indexed issuer, string revokeReason)",
  "event StatusChanged(uint256 indexed id, uint8 status)",
] as const;

export const VERIFICATION_LOG_ABI = [
  "function verifyCredential(uint256 credentialId, bytes32 docHash) returns (uint8)",
  "function getVerificationCount(uint256 credentialId) view returns (uint256)",
  "event CredentialVerified(uint256 indexed credentialId, address indexed verifier, bytes32 docHash, uint8 result)",
] as const;

export enum InstitutionStatus {
  None = 0,
  Pending = 1,
  Approved = 2,
  Suspended = 3,
  Closed = 4,
}

export enum CredentialStatus {
  None = 0,
  Issued = 1,
  Active = 2,
  Suspended = 3,
  Revoked = 4,
  Expired = 5,
}

export interface ChainCredential {
  id: number;
  institutionId: number;
  studentIdHash: string;
  title: string;
  docHash: string;
  ipfsCid: string;
  /** Stored status. */
  storedStatus: CredentialStatus;
  /** computeStatus(): Revoked wins, then expiry, otherwise the stored status. */
  status: CredentialStatus;
  issuedAt: number;
  expiresAt: number;
  issuer: string;
  revokedAt: number;
  revokeReason: string;
}

export interface ChainInstitution {
  id: number;
  name: string;
  did: string;
  admin: string;
  status: InstitutionStatus;
  registeredAt: number;
}

export interface SealKeyRecord {
  publicKey: string;
  /** 0 when the institution has no key with that id. */
  addedAt: number;
  /** 0 while the key is valid. */
  revokedAt: number;
}

/** Where readers look: the chain id and the three contract addresses. */
export interface ChainConfig {
  chainId: number;
  institutionRegistry: string;
  credentialRegistry: string;
  verificationLog: string;
}

/** Revocation reasons stored on chain as text, with their Albanian labels. */
export const REVOCATION_REASONS: Record<string, string> = {
  "data-error": "Gabim në të dhëna",
  replaced: "Zëvendësuar me diplomë të korrigjuar",
  "senate-decision": "Vendim i Senatit",
  "court-decision": "Vendim gjyqësor",
  fraud: "Parregullsi / mashtrim",
};

export const ZERO_HASH = "0x" + "0".repeat(64);

/** A provider for a fixed chain (no network detection), one request per call. */
export function createReadProvider(rpcUrl: string, chainId: number): JsonRpcProvider {
  const network = Network.from(chainId);
  return new JsonRpcProvider(rpcUrl, network, { staticNetwork: network, batchMaxCount: 1 });
}

export const institutionRegistry = (address: string, runner: ContractRunner) =>
  new Contract(address, INSTITUTION_REGISTRY_ABI, runner);

export const credentialRegistry = (address: string, runner: ContractRunner) =>
  new Contract(address, CREDENTIAL_REGISTRY_ABI, runner);

export const verificationLog = (address: string, runner: ContractRunner) =>
  new Contract(address, VERIFICATION_LOG_ABI, runner);

export async function readCredential(registry: Contract, id: number | bigint): Promise<ChainCredential> {
  const [c, status] = await Promise.all([registry.getCredential(id), registry.computeStatus(id)]);
  return {
    id: Number(c.id),
    institutionId: Number(c.institutionId),
    studentIdHash: c.studentIdHash,
    title: c.title,
    docHash: c.docHash,
    ipfsCid: c.ipfsCid,
    storedStatus: Number(c.status) as CredentialStatus,
    status: Number(status) as CredentialStatus,
    issuedAt: Number(c.issuedAt),
    expiresAt: Number(c.expiresAt),
    issuer: c.issuer,
    revokedAt: Number(c.revokedAt),
    revokeReason: c.revokeReason,
  };
}

/** The credential recorded for a document hash, or null when that hash was never issued. */
export async function readCredentialByDocHash(registry: Contract, docHash: string): Promise<ChainCredential | null> {
  const id: bigint = await registry.getByDocHash(docHash);
  return id === 0n ? null : readCredential(registry, id);
}

export async function readInstitution(registry: Contract, id: number | bigint): Promise<ChainInstitution> {
  const [i, did] = await Promise.all([registry.getInstitution(id), registry.getInstitutionDid(id)]);
  return {
    id: Number(i.id),
    name: i.name,
    did,
    admin: i.admin,
    status: Number(i.status) as InstitutionStatus,
    registeredAt: Number(i.registeredAt),
  };
}

export async function readSealKey(registry: Contract, institutionId: number | bigint, keyId: string): Promise<SealKeyRecord> {
  const k = await registry.getSealKey(institutionId, keyId);
  return { publicKey: k.publicKey, addedAt: Number(k.addedAt), revokedAt: Number(k.revokedAt) };
}
