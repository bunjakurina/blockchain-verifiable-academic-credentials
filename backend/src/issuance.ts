// Approval workflow and the issuance pipeline.
//   received --referent--> submitted --dean--> dean_approved --rector--> issuing --> issued
//   issuing: build VC -> JCS -> seal (ecdsa-jcs-2019) -> digest -> anchor on chain -> read back
//            -> encrypted verification copy + QR -> PDF with VC and receipt -> write-once storage
import crypto from "node:crypto";
import QRCode from "qrcode";
import {
  REVOCATION_REASONS,
  buildDiplomaCredential,
  credentialDigest,
  sealCopy,
  type AnchorReceipt,
  type DiplomaData,
  type SignedDiplomaCredential,
} from "@academic/shared";
import { appendAudit, audit } from "./audit";
import type { Role, SessionUser } from "./auth";
import type { ChainService } from "./chain";
import { config } from "./config";
import { pool, withTx } from "./db";
import { aad, decrypt, decryptJson, encrypt, sha256Hex, unwrapDataKey } from "./envelope";
import { HttpError } from "./errors";
import { renderDiplomaPdf } from "./pdf";
import { sealCredential } from "./seal";
import { getProgram, type ProgramRow, type StoredPii } from "./sems";
import { putOnce, readStored } from "./storage";

export type DiplomaStatus = "received" | "submitted" | "dean_approved" | "issuing" | "issued" | "rejected" | "revoked" | "failed";
export type Action = "submit" | "approve" | "reject" | "revoke" | "retry";
export const ACTIONS: Action[] = ["submit", "approve", "reject", "revoke", "retry"];

export interface DiplomaRow {
  id: string;
  sems_ref: string;
  diploma_number: string;
  program_code: string;
  faculty_code: string;
  status: DiplomaStatus;
  wrapped_dek: Buffer;
  pii: Buffer;
  vc: Buffer | null;
  vc_digest: string | null;
  receipt: AnchorReceipt | null;
  copy_id: string | null;
  copy_key: Buffer | null;
  pdf_path: string | null;
  pdf_sha256: string | null;
  rejection_reason: string | null;
  revocation: Record<string, unknown> | null;
  last_error: string | null;
  created_at: Date;
  updated_at: Date;
  issued_at: Date | null;
}

export const actorName = (u: SessionUser) => `${u.email} (${u.role})`;

export async function loadDiploma(id: string): Promise<DiplomaRow> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Diploma nuk u gjet");
  const { rows } = await pool.query<DiplomaRow>("SELECT * FROM diplomas WHERE id = $1", [id]);
  if (!rows[0]) throw new HttpError(404, "Diploma nuk u gjet");
  return rows[0];
}

export function readPii(row: DiplomaRow): StoredPii {
  return decryptJson<StoredPii>(unwrapDataKey(row.wrapped_dek), row.pii, aad(row.id, "pii"));
}

/** The actions this role may take on a case in this status (separation of duties). */
export function allowedActions(status: DiplomaStatus, role: Role): Action[] {
  const actions: Action[] = [];
  if (status === "received" && role === "referent") actions.push("submit", "reject");
  if (status === "submitted" && role === "dean") actions.push("approve", "reject");
  if (status === "dean_approved" && role === "rector") actions.push("approve", "reject");
  if (status === "failed" && (role === "rector" || role === "admin")) actions.push("retry");
  if (status === "issued" && (role === "rector" || role === "admin")) actions.push("revoke");
  return actions;
}

async function move(
  id: string,
  from: DiplomaStatus,
  to: DiplomaStatus,
  user: SessionUser,
  auditAction: string,
  details: Record<string, unknown> = {},
  extraSet = "",
  extraParams: unknown[] = [],
) {
  await withTx(async (c) => {
    const r = await c.query(`UPDATE diplomas SET status = $3, updated_at = now()${extraSet} WHERE id = $1 AND status = $2`, [id, from, to, ...extraParams]);
    if (r.rowCount !== 1) throw new HttpError(409, "Statusi i diplomës ka ndryshuar ndërkohë; rifreskoni faqen");
    await appendAudit(c, actorName(user), auditAction, id, details);
  });
}

export async function performAction(id: string, user: SessionUser, action: Action, body: { reason?: string; replacedBy?: string }, chain: ChainService) {
  const row = await loadDiploma(id);
  if (!allowedActions(row.status, user.role).includes(action)) throw new HttpError(403, "Ky veprim nuk lejohet për rolin tuaj në këtë fazë");
  switch (action) {
    case "submit":
      return move(id, "received", "submitted", user, "diploma.submitted");
    case "approve":
      if (row.status === "submitted") return move(id, "submitted", "dean_approved", user, "diploma.dean_approved");
      await move(id, "dean_approved", "issuing", user, "diploma.rector_approved");
      return runIssuance(id, actorName(user), chain);
    case "retry":
      await move(id, "failed", "issuing", user, "diploma.retry");
      return runIssuance(id, actorName(user), chain);
    case "reject": {
      const reason = body.reason?.trim();
      if (!reason) throw new HttpError(400, "Shkruani arsyen e refuzimit");
      return move(id, row.status, "rejected", user, "diploma.rejected", { reason }, ", rejection_reason = $4", [reason.slice(0, 500)]);
    }
    case "revoke":
      return revokeDiploma(row, user, body, chain);
  }
}

function toDiplomaData(row: DiplomaRow, pii: StoredPii, p: ProgramRow): DiplomaData {
  return {
    diplomaId: row.id,
    diplomaNumber: row.diploma_number,
    student: pii.student,
    programme: {
      code: p.code,
      name: p.name,
      faculty: p.faculty,
      level: p.level,
      eqfLevel: p.eqf_level,
      degreeTitle: p.degree_title,
      accreditation: { agency: "Agjencia e Kosovës për Akreditim (AKA)", decision: p.accreditation_decision, validUntil: p.accredited_until },
    },
    ects: pii.ects,
    averageGrade: pii.averageGrade,
    thesisTitle: pii.thesisTitle,
    completionDate: pii.completionDate,
  };
}

async function runIssuance(id: string, actor: string, chain: ChainService) {
  try {
    await issue(id, actor, chain);
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    await withTx(async (c) => {
      await c.query("UPDATE diplomas SET status = 'failed', last_error = $2, updated_at = now() WHERE id = $1 AND status = 'issuing'", [id, message]);
      await appendAudit(c, actor, "diploma.issue_failed", id, { error: message });
    });
    throw new HttpError(502, `Lëshimi dështoi: ${message}`);
  }
}

async function issue(id: string, actor: string, chain: ChainService) {
  const row = await loadDiploma(id);
  if (row.status !== "issuing") throw new HttpError(409, "Diploma nuk është në fazën e lëshimit");
  const dek = unwrapDataKey(row.wrapped_dek);

  // 1-3. Credential, JCS and seal. Kept after the first attempt so a retry anchors the same digest.
  let vc: SignedDiplomaCredential;
  if (row.vc) {
    vc = decryptJson<SignedDiplomaCredential>(dek, row.vc, aad(id, "vc"));
  } else {
    const pii = decryptJson<StoredPii>(dek, row.pii, aad(id, "pii"));
    const program = await getProgram(row.program_code);
    if (!program) throw new Error(`Programi ${row.program_code} mungon`);
    const unsigned = buildDiplomaCredential(
      toDiplomaData(row, pii, program),
      { did: config.issuerDid, name: config.issuerName },
      { chainId: chain.deployment.chainId, registry: chain.deployment.diplomaRegistry },
      new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    );
    vc = await sealCredential(unsigned);
    const digest = await credentialDigest(vc);
    await withTx(async (c) => {
      await c.query("UPDATE diplomas SET vc = $2, vc_digest = $3, updated_at = now() WHERE id = $1", [id, encrypt(dek, JSON.stringify(vc), aad(id, "vc")), digest]);
      await appendAudit(c, actor, "diploma.sealed", id, { digest, verificationMethod: vc.proof.verificationMethod });
    });
  }
  const digest = await credentialDigest(vc);

  // 4. Anchor on the private chain (the service reads the record back and compares it)
  const receipt = await chain.anchor(digest);
  await audit(actor, "diploma.anchored", id, { digest, transactionHash: receipt.transactionHash, blockNumber: receipt.blockNumber });

  // 5. Verification copy behind the QR, then the PDF, then write-once storage
  const copyId = crypto.randomUUID();
  const { key, envelope } = await sealCopy(copyId, { vc, receipt });
  const verifyUrl = `${config.publicUrl}/v/${copyId}#k=${key}`;
  const pdf = Buffer.from(await renderDiplomaPdf({ vc, receipt, verifyUrl }));
  const pdfSha256 = sha256Hex(pdf);
  const year = vc.credentialSubject.achievement.completionDate.slice(0, 4);
  const pdfPath = await putOnce(`pdf/${year}`, `${id}-${Date.now().toString(36)}.pdf.enc`, encrypt(dek, pdf, aad(id, "pdf")));

  await withTx(async (c) => {
    await c.query("INSERT INTO verification_copies (id, envelope) VALUES ($1, $2)", [copyId, envelope]);
    await c.query(
      `UPDATE diplomas SET status = 'issued', receipt = $2, copy_id = $3, copy_key = $4, pdf_path = $5, pdf_sha256 = $6,
              last_error = NULL, issued_at = now(), updated_at = now()
        WHERE id = $1 AND status = 'issuing'`,
      [id, receipt, copyId, encrypt(dek, key, aad(id, "copy-key")), pdfPath, pdfSha256],
    );
    await appendAudit(c, actor, "diploma.issued", id, { copyId, pdfSha256, pdfPath });
  });
}

async function revokeDiploma(row: DiplomaRow, user: SessionUser, body: { reason?: string; replacedBy?: string }, chain: ChainService) {
  const reason = body.reason ?? "";
  if (!Object.hasOwn(REVOCATION_REASONS, reason)) throw new HttpError(400, "Zgjidhni arsyen e revokimit");
  if (!row.vc_digest) throw new HttpError(409, "Diploma nuk ka gjurmë në blockchain");
  let replacedBy: string | undefined;
  let replacedByNumber: string | undefined;
  if (body.replacedBy?.trim()) {
    const { rows } = await pool.query<{ vc_digest: string | null; diploma_number: string; status: string }>(
      "SELECT vc_digest, diploma_number, status FROM diplomas WHERE diploma_number = $1",
      [body.replacedBy.trim()],
    );
    const replacement = rows[0];
    if (!replacement || replacement.status !== "issued" || !replacement.vc_digest || replacement.diploma_number === row.diploma_number) {
      throw new HttpError(400, "Diploma zëvendësuese duhet të jetë një diplomë tjetër e lëshuar");
    }
    replacedBy = replacement.vc_digest;
    replacedByNumber = replacement.diploma_number;
  }
  const tx = await chain.revoke(row.vc_digest, reason, replacedBy);
  const revocation = { reason, replacedBy: replacedBy ?? null, replacedByNumber: replacedByNumber ?? null, ...tx, by: actorName(user) };
  await move(row.id, "issued", "revoked", user, "diploma.revoked", revocation, ", revocation = $4", [revocation]);
}

export async function listDiplomas(status?: string) {
  const { rows } = status
    ? await pool.query<DiplomaRow>("SELECT * FROM diplomas WHERE status = $1 ORDER BY updated_at DESC", [status])
    : await pool.query<DiplomaRow>("SELECT * FROM diplomas ORDER BY updated_at DESC");
  const programs = new Map((await pool.query<ProgramRow>("SELECT * FROM programs")).rows.map((p) => [p.code, p]));
  return rows.map((r) => {
    const pii = readPii(r);
    const p = programs.get(r.program_code);
    return {
      id: r.id,
      diplomaNumber: r.diploma_number,
      name: `${pii.student.givenName} ${pii.student.familyName}`,
      programme: p?.name ?? r.program_code,
      level: p?.level ?? "",
      completionDate: pii.completionDate,
      status: r.status,
      updatedAt: r.updated_at,
    };
  });
}

export async function verificationLink(row: DiplomaRow): Promise<string | null> {
  if (!row.copy_id || !row.copy_key) return null;
  const key = decrypt(unwrapDataKey(row.wrapped_dek), row.copy_key, aad(row.id, "copy-key")).toString("utf8");
  return `${config.publicUrl}/v/${row.copy_id}#k=${key}`;
}

export async function diplomaDetail(id: string, user: SessionUser) {
  const row = await loadDiploma(id);
  const pii = readPii(row);
  const p = await getProgram(row.program_code);
  const verifyUrl = await verificationLink(row);
  const history = await pool.query<{ at: Date; actor: string; action: string; details: Record<string, unknown> }>(
    "SELECT at, actor, action, details FROM audit_log WHERE entity_id = $1 ORDER BY id",
    [id],
  );
  return {
    id: row.id,
    diplomaNumber: row.diploma_number,
    semsRef: row.sems_ref,
    status: row.status,
    student: pii.student,
    ects: pii.ects,
    averageGrade: pii.averageGrade,
    thesisTitle: pii.thesisTitle ?? null,
    completionDate: pii.completionDate,
    programme: p && {
      code: p.code,
      name: p.name,
      level: p.level,
      eqfLevel: p.eqf_level,
      faculty: p.faculty,
      degreeTitle: p.degree_title,
      requiredEcts: p.required_ects,
      accreditation: { decision: p.accreditation_decision, from: p.accredited_from, until: p.accredited_until },
    },
    digest: row.vc_digest,
    receipt: row.receipt,
    revocation: row.revocation,
    rejectionReason: row.rejection_reason,
    lastError: row.last_error,
    verifyUrl,
    qrDataUrl: verifyUrl ? await QRCode.toDataURL(verifyUrl, { errorCorrectionLevel: "M", margin: 1, scale: 6 }) : null,
    pdfAvailable: Boolean(row.pdf_path),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    issuedAt: row.issued_at,
    actions: allowedActions(row.status, user.role),
    history: history.rows,
  };
}

export async function diplomaPdf(id: string): Promise<{ pdf: Buffer; filename: string }> {
  const row = await loadDiploma(id);
  if (!row.pdf_path) throw new HttpError(404, "PDF-ja nuk është krijuar ende");
  const pdf = decrypt(unwrapDataKey(row.wrapped_dek), await readStored(row.pdf_path), aad(id, "pdf"));
  if (sha256Hex(pdf) !== row.pdf_sha256) throw new HttpError(500, "Integriteti i PDF-së nuk u konfirmua");
  return { pdf, filename: `diploma-${row.diploma_number}.pdf` };
}
