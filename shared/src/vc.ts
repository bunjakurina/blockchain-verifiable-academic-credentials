// The diploma credential (W3C Verifiable Credentials Data Model 2.0) and the anchoring receipt.
// Owner: Rina. Field list and meaning: docs/data-model.md.

import { sha256, toHex, utf8 } from "./bytes.ts";
import type { DataIntegrityProof } from "./dataIntegrity.ts";
import { canonicalize } from "./jcs.ts";

export const VC_CONTEXT_V2 = "https://www.w3.org/ns/credentials/v2";
export const CREDENTIAL_TYPE = "DiplomaCredential";

export type DegreeLevel = "Bachelor" | "Master" | "Doktoraturë";

export interface Accreditation {
  agency: string;
  decision: string;
  /** "YYYY-MM-DD" */
  validUntil: string;
}

/** What the backend takes from the SEMS case and the programme register, before sealing. */
export interface DiplomaData {
  /** UUID of the diploma case. Becomes the credential id urn:uuid:<diplomaId>. */
  diplomaId: string;
  diplomaNumber: string;
  student: {
    studentId: string;
    givenName: string;
    familyName: string;
    /** "YYYY-MM-DD" */
    birthDate: string;
    birthPlace: string;
  };
  programme: {
    code: string;
    name: string;
    faculty: string;
    level: DegreeLevel;
    eqfLevel: number;
    /** The academic title the programme gives. */
    degreeTitle: string;
    accreditation: Accreditation;
  };
  ects: number;
  averageGrade: number;
  /** "YYYY-MM-DD" */
  completionDate: string;
}

export interface Achievement {
  diplomaNumber: string;
  title: string;
  level: DegreeLevel;
  eqfLevel: number;
  programme: string;
  programmeCode: string;
  faculty: string;
  ects: number;
  averageGrade: number;
  completionDate: string;
  accreditation: Accreditation;
}

export interface DiplomaCredential {
  "@context": string[];
  id: string;
  type: string[];
  issuer: { id: string; name: string };
  validFrom: string;
  credentialSubject: {
    studentId: string;
    givenName: string;
    familyName: string;
    birthDate: string;
    birthPlace: string;
    achievement: Achievement;
  };
  /** Where the status is read: CredentialRegistry on this chain. */
  credentialStatus: { chainId: number; registry: string };
  proof?: DataIntegrityProof;
}

export type SealedDiplomaCredential = DiplomaCredential & { proof: DataIntegrityProof };

/** Proof of anchoring, embedded in the PDF next to the sealed credential. */
export interface AnchorReceipt {
  chainId: number;
  /** CredentialRegistry address. */
  registry: string;
  /** docHash of the sealed credential. */
  digest: string;
  transactionHash: string;
  blockNumber: number;
  blockHash: string;
  /** Block time, ISO 8601 UTC. */
  anchoredAt: string;
  institutionId: number;
  issuerAccount: string;
}

const ISO_UTC_SECONDS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/**
 * Builds the unsealed credential. The result depends only on the arguments, so the same data always
 * gives the same credential and the same digest. validFrom is ISO 8601 UTC without milliseconds.
 */
export function buildDiplomaCredential(
  data: DiplomaData,
  issuer: { did: string; name: string },
  status: { chainId: number; registry: string },
  validFrom: string,
): DiplomaCredential {
  if (!issuer.did.startsWith("did:")) throw new Error("issuer.did must be a DID");
  if (!ISO_UTC_SECONDS.test(validFrom)) throw new Error("validFrom must be ISO 8601 UTC without milliseconds");
  if (!Number.isInteger(status.chainId) || status.chainId <= 0) throw new Error("status.chainId must be a positive integer");
  if (!/^0x[0-9a-fA-F]{40}$/.test(status.registry)) throw new Error("status.registry must be a 0x address");

  const p = data.programme;
  return {
    "@context": [VC_CONTEXT_V2],
    id: `urn:uuid:${data.diplomaId}`,
    type: ["VerifiableCredential", CREDENTIAL_TYPE],
    issuer: { id: issuer.did, name: issuer.name },
    validFrom,
    credentialSubject: {
      studentId: data.student.studentId,
      givenName: data.student.givenName,
      familyName: data.student.familyName,
      birthDate: data.student.birthDate,
      birthPlace: data.student.birthPlace,
      achievement: {
        diplomaNumber: data.diplomaNumber,
        title: p.degreeTitle,
        level: p.level,
        eqfLevel: p.eqfLevel,
        programme: p.name,
        programmeCode: p.code,
        faculty: p.faculty,
        ects: data.ects,
        averageGrade: Math.round(data.averageGrade * 100) / 100,
        completionDate: data.completionDate,
        accreditation: { agency: p.accreditation.agency, decision: p.accreditation.decision, validUntil: p.accreditation.validUntil },
      },
    },
    credentialStatus: { chainId: status.chainId, registry: status.registry },
  };
}

/** The value anchored on chain as docHash: "0x" + hex SHA-256 of the JCS form of the (sealed) credential. */
export async function credentialDigest(credential: object): Promise<string> {
  return "0x" + toHex(await sha256(utf8(canonicalize(credential))));
}
