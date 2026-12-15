// ABIs of the KADIS contracts (human-readable form) and typed read helpers.
import { Contract, JsonRpcProvider, Network, decodeBytes32String, type ContractRunner } from "ethers";

export const INSTITUTION_REGISTRY_ABI = [
  "function GOVERNOR_ROLE() view returns (bytes32)",
  "function hasRole(bytes32 role, address account) view returns (bool)",
  "function institutionCount() view returns (uint32)",
  "function addInstitution(string did, string name) returns (uint32)",
  "function setInstitutionActive(uint32 id, bool active)",
  "function addIssuer(uint32 id, address issuer)",
  "function removeIssuer(address issuer)",
  "function addSealKey(uint32 id, string keyId, bytes publicKey)",
  "function revokeSealKey(uint32 id, string keyId)",
  "function getSealKey(uint32 id, string keyId) view returns (tuple(bytes publicKey, uint64 addedAt, uint64 revokedAt))",
  "function institutionOf(address issuer) view returns (uint32)",
  "function activeInstitutionOf(address issuer) view returns (uint32)",
  "function idOfDid(string did) view returns (uint32)",
  "function getInstitution(uint32 id) view returns (tuple(string did, string name, bool active, uint64 registeredAt))",
  "event InstitutionAdded(uint32 indexed id, string did, string name)",
  "event InstitutionStatusChanged(uint32 indexed id, bool active)",
  "event IssuerAdded(uint32 indexed id, address indexed issuer)",
  "event IssuerRemoved(uint32 indexed id, address indexed issuer)",
  "event SealKeyAdded(uint32 indexed id, string keyId, bytes publicKey)",
  "event SealKeyRevoked(uint32 indexed id, string keyId)",
  "error EmptyValue()",
  "error UnknownInstitution(uint32 id)",
  "error DidAlreadyRegistered(string did)",
  "error IssuerAlreadyAssigned(address issuer, uint32 id)",
  "error NotAnIssuer(address issuer)",
  "error InvalidPublicKey()",
  "error SealKeyExists(uint32 id, string keyId)",
  "error UnknownSealKey(uint32 id, string keyId)",
  "error AccessControlUnauthorizedAccount(address account, bytes32 neededRole)",
] as const;

export const DIPLOMA_REGISTRY_ABI = [
  "function institutions() view returns (address)",
  "function totalIssued() view returns (uint256)",
  "function totalRevoked() view returns (uint256)",
  "function issue(bytes32 digest)",
  "function issueBatch(bytes32[] digests)",
  "function revoke(bytes32 digest, bytes32 reason, bytes32 replacedBy)",
  "function getRecord(bytes32 digest) view returns (tuple(uint32 institutionId, address issuer, uint64 issuedAt, uint8 status, uint64 revokedAt, bytes32 reason, bytes32 replacedBy))",
  "event DiplomaIssued(bytes32 indexed digest, uint32 indexed institutionId, address indexed issuer)",
  "event DiplomaRevoked(bytes32 indexed digest, uint32 indexed institutionId, bytes32 reason, bytes32 replacedBy)",
  "error NotAnActiveIssuer(address account)",
  "error EmptyDigest()",
  "error AlreadyRecorded(bytes32 digest)",
  "error UnknownDiploma(bytes32 digest)",
  "error AlreadyRevoked(bytes32 digest)",
  "error WrongInstitution(bytes32 digest, uint32 institutionId)",
] as const;

export enum RecordStatus {
  None = 0,
  Active = 1,
  Revoked = 2,
}

export interface ChainRecord {
  institutionId: number;
  issuer: string;
  issuedAt: number;
  status: RecordStatus;
  revokedAt: number;
  reason: string;
  replacedBy: string;
}

export interface Institution {
  id: number;
  did: string;
  name: string;
  active: boolean;
  registeredAt: number;
}

export interface SealKeyRecord {
  publicKey: string;
  addedAt: number;
  revokedAt: number;
}

/** Where the verifier looks: the chain id and the two registry addresses. */
export interface ChainConfig {
  chainId: number;
  diplomaRegistry: string;
  institutionRegistry: string;
}

/** Revocation reasons stored on chain as bytes32 text, with their Albanian labels. */
export const REVOCATION_REASONS: Record<string, string> = {
  "data-error": "Gabim në të dhëna",
  replaced: "Zëvendësuar me diplomë të korrigjuar",
  "senate-decision": "Vendim i Senatit",
  "court-decision": "Vendim gjyqësor",
  fraud: "Parregullsi / mashtrim",
};

export const ZERO_HASH = "0x" + "0".repeat(64);

function reasonText(value: string): string {
  try {
    return decodeBytes32String(value);
  } catch {
    return value;
  }
}

/** A provider for a read-only RPC gateway: fixed chain id, one request per call. */
export function createReadProvider(rpcUrl: string, chainId: number): JsonRpcProvider {
  const network = Network.from(chainId);
  return new JsonRpcProvider(rpcUrl, network, { staticNetwork: network, batchMaxCount: 1 });
}

export function diplomaRegistry(address: string, runner: ContractRunner) {
  return new Contract(address, DIPLOMA_REGISTRY_ABI, runner);
}

export function institutionRegistry(address: string, runner: ContractRunner) {
  return new Contract(address, INSTITUTION_REGISTRY_ABI, runner);
}

export async function readRecord(registry: Contract, digest: string): Promise<ChainRecord> {
  const r = await registry.getRecord(digest);
  return {
    institutionId: Number(r.institutionId),
    issuer: r.issuer,
    issuedAt: Number(r.issuedAt),
    status: Number(r.status) as RecordStatus,
    revokedAt: Number(r.revokedAt),
    reason: reasonText(r.reason),
    replacedBy: r.replacedBy,
  };
}

export async function readInstitution(registry: Contract, id: number): Promise<Institution> {
  const i = await registry.getInstitution(id);
  return { id, did: i.did, name: i.name, active: i.active, registeredAt: Number(i.registeredAt) };
}

export async function readSealKey(registry: Contract, institutionId: number, keyId: string): Promise<SealKeyRecord> {
  const k = await registry.getSealKey(institutionId, keyId);
  return { publicKey: k.publicKey, addedAt: Number(k.addedAt), revokedAt: Number(k.revokedAt) };
}
