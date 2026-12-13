// The diploma credential (W3C Verifiable Credentials Data Model 2.0) and the anchoring receipt.
import type { DataIntegrityProof } from "./dataIntegrity";
import { sha256, toHex, utf8 } from "./bytes";
import { canonicalize } from "./jcs";

export const VC_CONTEXT_V2 = "https://www.w3.org/ns/credentials/v2";
export const CREDENTIAL_TYPE = "KadisDiplomaCredential";

export type DegreeLevel = "Bachelor" | "Master" | "Doktoraturë";

/** What the connector takes from SEMS and the programme register, before sealing. */
export interface DiplomaData {
  diplomaId: string;
  diplomaNumber: string;
  student: {
    studentId: string;
    givenName: string;
    familyName: string;
    birthDate: string;
    birthPlace: string;
  };
  programme: {
    code: string;
    name: string;
    faculty: string;
    level: DegreeLevel;
    eqfLevel: number;
    degreeTitle: string;
    accreditation: { agency: string; decision: string; validUntil: string };
  };
  ects: number;
  averageGrade: number;
  thesisTitle?: string;
  completionDate: string;
}

export interface DiplomaCredential {
  "@context": string[];
  id: string;
  type: string[];
  issuer: { id: string; name: string };
  validFrom: string;
  name: string;
  credentialSubject: {
    type: "Graduate";
    studentId: string;
    givenName: string;
    familyName: string;
    birthDate: string;
    birthPlace: string;
    achievement: {
      type: "Diploma";
      diplomaNumber: string;
      title: string;
      level: DegreeLevel;
      eqfLevel: number;
      programme: string;
      programmeCode: string;
      faculty: string;
      ects: number;
      averageGrade: number;
      gradingScale: string;
      thesisTitle?: string;
      completionDate: string;
      accreditation: { agency: string; decision: string; validUntil: string };
    };
  };
  credentialStatus: {
    id: string;
    type: "KadisBlockchainStatus";
    chainId: number;
    registry: string;
  };
  proof?: DataIntegrityProof;
}

export type SignedDiplomaCredential = DiplomaCredential & { proof: DataIntegrityProof };

/** Proof of anchoring returned by KADIS and embedded in the PDF as ankorimi.json. */
export interface AnchorReceipt {
  type: "KadisAnchorReceipt";
  version: 1;
  chainId: number;
  registry: string;
  digest: string;
  transactionHash: string;
  blockNumber: number;
  blockHash: string;
  anchoredAt: string;
  institutionId: number;
  issuerAccount: string;
}

export function buildDiplomaCredential(
  data: DiplomaData,
  issuer: { did: string; name: string },
  status: { chainId: number; registry: string },
  validFrom: string,
): DiplomaCredential {
  const a = data.programme;
  const achievement: DiplomaCredential["credentialSubject"]["achievement"] = {
    type: "Diploma",
    diplomaNumber: data.diplomaNumber,
    title: a.degreeTitle,
    level: a.level,
    eqfLevel: a.eqfLevel,
    programme: a.name,
    programmeCode: a.code,
    faculty: a.faculty,
    ects: data.ects,
    averageGrade: Math.round(data.averageGrade * 100) / 100,
    gradingScale: "6-10",
    completionDate: data.completionDate,
    accreditation: { ...a.accreditation },
  };
  if (data.thesisTitle) achievement.thesisTitle = data.thesisTitle;
  return {
    "@context": [VC_CONTEXT_V2],
    id: `urn:uuid:${data.diplomaId}`,
    type: ["VerifiableCredential", CREDENTIAL_TYPE],
    issuer: { id: issuer.did, name: issuer.name },
    validFrom,
    name: `Diplomë ${a.level} - ${a.name}`,
    credentialSubject: {
      type: "Graduate",
      studentId: data.student.studentId,
      givenName: data.student.givenName,
      familyName: data.student.familyName,
      birthDate: data.student.birthDate,
      birthPlace: data.student.birthPlace,
      achievement,
    },
    credentialStatus: {
      id: `eip155:${status.chainId}:${status.registry}`,
      type: "KadisBlockchainStatus",
      chainId: status.chainId,
      registry: status.registry,
    },
  };
}

/** The value anchored on chain: SHA-256 of the JCS form of the sealed credential, 0x-hex. */
export async function credentialDigest(credential: object): Promise<string> {
  return "0x" + toHex(await sha256(utf8(canonicalize(credential))));
}
