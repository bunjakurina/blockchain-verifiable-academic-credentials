// Approval workflow and the issuance pipeline. Owner: Rina. States and roles: docs/state-machine.md.
//
//   received --referent submit--> submitted --dean approve--> dean_approved --rector approve--> issuing --> issued
//   issuing: build VC -> seal -> digest -> ChainService.issue (reads back and compares) -> verification copy
//            -> PDF with QR -> write-once storage -> issued
//   Any failure while issuing -> failed (last_error). retry runs the pipeline again: the sealed VC is kept,
//   and a digest that is already on chain is never issued a second time.

import crypto from "node:crypto";
import { concat, keccak256, toUtf8Bytes } from "ethers";
import {
  buildDiplomaCredential,
  credentialDigest,
  readCredentialByDocHash,
  REVOCATION_REASONS,
  type AnchorReceipt,
  type DiplomaData,
  type SealedDiplomaCredential,
} from "@academic/shared";
import type { Role, SessionUser } from "./auth.ts";
import type { ChainService, IssueResult } from "./chain.ts";
import type { Config } from "./config.ts";
import { type Pool, withTx } from "./db.ts";
import { HttpError } from "./errors.ts";
import type { Seal } from "./seal.ts";
import { aad, dateOnly, type Envelope, programFinder, type ProgramRow, type StoredPii } from "./sems.ts";
import type { Storage } from "./storage.ts";

export const CASE_STATUSES = ["received", "submitted", "dean_approved", "issuing", "issued", "rejected", "revoked", "failed"] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export const ACTIONS = ["submit", "approve", "reject", "retry", "revoke"] as const;
export type Action = (typeof ACTIONS)[number];

/** Actions that approve a step of the case. One user may do at most one of them per case. */
const APPROVAL_ACTIONS: readonly Action[] = ["submit", "approve"];

export interface ActionContext {
  /** The user asking. */
  userId?: number;
  /** Who already submitted or approved this case (submitted_by, dean_approved_by, rector_approved_by). */
  approvers?: readonly (number | null)[];
  /** A referent or dean with a faculty acts only on cases of that faculty. */
  userFaculty?: string | null;
  caseFaculty?: string;
}

/** The actions `role` may take on a case in `status` (docs/state-machine.md), with separation of duties. */
export function allowedActions(status: CaseStatus, role: Role, ctx: ActionContext = {}): Action[] {
  const actions: Action[] = [];
  if (status === "received" && role === "referent") actions.push("submit", "reject");
  if (status === "submitted" && role === "dean") actions.push("approve", "reject");
  if (status === "dean_approved" && role === "rector") actions.push("approve", "reject");
  if (status === "failed" && (role === "rector" || role === "admin")) actions.push("retry");
  if (status === "issued" && (role === "rector" || role === "admin")) actions.push("revoke");

  if ((role === "referent" || role === "dean") && ctx.userFaculty && ctx.caseFaculty && ctx.userFaculty !== ctx.caseFaculty) {
    return [];
  }
  if (ctx.userId !== undefined && ctx.approvers?.includes(ctx.userId)) {
    return actions.filter((a) => !APPROVAL_ACTIONS.includes(a));
  }
  return actions;
}

// ---------------------------------------------------------------------------
// Dependencies. Shefket's modules are not in main yet; they are passed in with the same
// names and signatures as in his branch. TODO(#34): wire them in app.ts once merged.
// ---------------------------------------------------------------------------

export interface IssuanceEnvelope extends Envelope {
  unwrapDataKey(wrapped: Buffer): Buffer;
  decrypt(dek: Buffer, blob: Buffer, additionalData: string): Buffer;
}

/** audit.ts: appends one entry to the hash-chained audit log. */
export type AuditFn = (actor: string, action: string, entityId: string | null, details?: Record<string, unknown>) => Promise<unknown>;

/** shared/src/copy.ts: encrypts the verification copy; the key goes into the QR fragment only. */
export type SealCopyFn = (copyId: string, payload: unknown) => Promise<{ key: string; envelope: unknown }>;

/** pdf.ts: the human-readable diploma with the QR, the sealed VC and the receipt attached. */
export type RenderPdfFn = (input: { vc: SealedDiplomaCredential; receipt: AnchorReceipt; verifyUrl: string }) => Promise<Uint8Array>;

export interface IssuanceDeps {
  config: Config;
  pool: Pool;
  storage: Storage;
  chain: () => ChainService;
  seal: () => Seal;
  envelope?: IssuanceEnvelope;
  audit?: AuditFn;
  sealCopy?: SealCopyFn;
  renderDiplomaPdf?: RenderPdfFn;
}

function required<T>(value: T | undefined, what: string): T {
  if (!value) throw new HttpError(503, `${what} nuk është ende i lidhur me backend-in`);
  return value;
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

export interface DiplomaRow {
  id: string;
  sems_ref: string;
  diploma_number: string;
  program_code: string;
  faculty_code: string;
  status: CaseStatus;
  wrapped_dek: Buffer;
  pii: Buffer;
  vc: Buffer | null;
  vc_digest: string | null;
  receipt: AnchorReceipt | null;
  credential_id: string | null;
  copy_id: string | null;
  copy_key: Buffer | null;
  pdf_path: string | null;
  pdf_sha256: string | null;
  rejection_reason: string | null;
  revocation: Record<string, unknown> | null;
  last_error: string | null;
  submitted_by: number | null;
  dean_approved_by: number | null;
  rector_approved_by: number | null;
  created_at: Date;
  updated_at: Date;
  issued_at: Date | null;
}

export const actorName = (u: Pick<SessionUser, "email" | "role">) => `${u.email} (${u.role})`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha256Hex = (data: Uint8Array) => crypto.createHash("sha256").update(data).digest("hex");
const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

export function createIssuance(deps: IssuanceDeps) {
  const { config, pool, storage } = deps;
  const findProgram = programFinder(pool);

  async function loadDiploma(id: string): Promise<DiplomaRow> {
    if (!UUID.test(id)) throw new HttpError(404, "Diploma nuk u gjet");
    const { rows } = await pool.query<DiplomaRow>("SELECT * FROM diplomas WHERE id = $1", [id]);
    if (!rows[0]) throw new HttpError(404, "Diploma nuk u gjet");
    return rows[0];
  }

  /** Audit entries for one case, oldest first. Empty until audit.ts (#34) creates the audit_log table. */
  async function auditHistory(id: string): Promise<{ at: string; actor: string; action: string; details: Record<string, unknown> }[]> {
    const { rows: table } = await pool.query<{ t: string | null }>("SELECT to_regclass('audit_log')::text AS t");
    if (!table[0]?.t) return [];
    const { rows } = await pool.query<{ at: Date | string; actor: string; action: string; details: Record<string, unknown> | null }>(
      "SELECT at, actor, action, details FROM audit_log WHERE entity_id = $1 ORDER BY id",
      [id],
    );
    return rows.map((r) => ({
      at: r.at instanceof Date ? r.at.toISOString() : String(r.at),
      actor: r.actor,
      action: r.action,
      details: r.details ?? {},
    }));
  }

  function dataKey(row: DiplomaRow): Buffer {
    return required(deps.envelope, "Enkriptimi (envelope.ts)").unwrapDataKey(row.wrapped_dek);
  }

  function readPii(row: DiplomaRow, dek: Buffer = dataKey(row)): StoredPii {
    const envelope = required(deps.envelope, "Enkriptimi (envelope.ts)");
    return JSON.parse(envelope.decrypt(dek, row.pii, aad(row.id, "pii")).toString("utf8")) as StoredPii;
  }

  async function writeAudit(actor: string, action: string, id: string | null, details: Record<string, unknown> = {}) {
    await required(deps.audit, "Auditimi (audit.ts)")(actor, action, id, details);
  }

  /** Moves one case from `from` to `to`. Two concurrent clicks: the second one gets 409. */
  async function move(id: string, from: CaseStatus, to: CaseStatus, set: Record<string, unknown> = {}) {
    const columns = Object.keys(set);
    const assignments = columns.map((c, i) => `, ${c} = $${i + 4}`).join("");
    const result = await pool.query(
      `UPDATE diplomas SET status = $3, updated_at = now()${assignments} WHERE id = $1 AND status = $2`,
      [id, from, to, ...columns.map((c) => set[c])],
    );
    if (result.rowCount !== 1) throw new HttpError(409, "Rasti ndryshoi ndërkohë. Rifreskoni faqen.");
  }

  function actionContext(row: DiplomaRow, user: SessionUser): ActionContext {
    return {
      userId: user.id,
      approvers: [row.submitted_by, row.dean_approved_by, row.rector_approved_by],
      userFaculty: user.facultyCode,
      caseFaculty: row.faculty_code,
    };
  }

  function diplomaData(row: DiplomaRow, pii: StoredPii, p: ProgramRow): DiplomaData {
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
        accreditation: {
          agency: p.accreditation_agency,
          decision: p.accreditation_decision,
          validUntil: dateOnly(p.accredited_until),
        },
      },
      ects: pii.ects,
      averageGrade: pii.averageGrade,
      completionDate: pii.completionDate,
    };
  }

  /** Anchors `digest`, or recovers the earlier anchoring when the digest is already on chain. */
  async function anchor(row: DiplomaRow, pii: StoredPii, p: ProgramRow, digest: string): Promise<IssueResult> {
    const chain = deps.chain();
    const existing = await readCredentialByDocHash(chain.credentials(), digest);
    if (existing) {
      // A previous attempt reached the chain but stopped before saving the receipt. Do not issue again.
      if (existing.issuer !== chain.issuer.address) throw new Error("Gjurma është në zinxhir nga një llogari tjetër");
      const registry = chain.credentials();
      const logs = await registry.queryFilter(registry.filters.CredentialIssued(existing.id));
      if (!logs[0]) throw new Error("Transaksioni i ankorimit të mëparshëm nuk u gjet");
      return chain.waitAndReadBack(logs[0].transactionHash, digest);
    }

    const institutionId = BigInt(await chain.institutions().activeInstitutionOf(chain.issuer.address));
    if (institutionId === 0n) throw new Error("Llogaria lëshuese nuk është issuer aktiv i një institucioni të aprovuar");
    return chain.issue({
      institutionId,
      studentIdHash: keccak256(concat(["0x" + pii.studentIdSalt, toUtf8Bytes(pii.student.studentId)])),
      title: p.degree_title,
      docHash: digest,
      // The PDF carries the anchoring receipt, so its hash cannot exist before this transaction.
      // ipfsCid therefore names the stored sealed credential by its content hash (see docs/api-staff.md).
      ipfsCid: "local-" + digest.slice(2),
      expiresAt: 0,
    });
  }

  /** The issuance pipeline. Runs only on a case in "issuing". */
  async function issue(id: string, actor: string) {
    const envelope = required(deps.envelope, "Enkriptimi (envelope.ts)");
    const sealCopy = required(deps.sealCopy, "Kopja e verifikimit (sealCopy)");
    const renderDiplomaPdf = required(deps.renderDiplomaPdf, "PDF-ja (renderDiplomaPdf)");

    let row = await loadDiploma(id);
    if (row.status !== "issuing") throw new HttpError(409, "Diploma nuk është në fazën e lëshimit");
    const dek = dataKey(row);
    const pii = readPii(row, dek);
    const program = await findProgram(row.program_code);
    if (!program) throw new Error(`Programi ${row.program_code} mungon`);

    // 1-3. Build, seal, digest. Kept after the first attempt, so a retry anchors the same digest.
    let vc: SealedDiplomaCredential;
    if (row.vc) {
      vc = JSON.parse(envelope.decrypt(dek, row.vc, aad(id, "vc")).toString("utf8")) as SealedDiplomaCredential;
    } else {
      const chain = deps.chain();
      const unsigned = buildDiplomaCredential(
        diplomaData(row, pii, program),
        { did: config.env.ISSUER_DID, name: config.env.ISSUER_NAME },
        { chainId: config.chainId, registry: chain.addresses().credentialRegistry },
        nowIso(),
      );
      vc = await deps.seal().sealCredential(unsigned);
      const sealedDigest = await credentialDigest(vc);
      await pool.query("UPDATE diplomas SET vc = $2, vc_digest = $3, updated_at = now() WHERE id = $1", [
        id,
        envelope.encrypt(dek, JSON.stringify(vc), aad(id, "vc")),
        sealedDigest,
      ]);
      await writeAudit(actor, "diploma.sealed", id, { digest: sealedDigest, verificationMethod: vc.proof.verificationMethod });
    }
    const digest = await credentialDigest(vc);
    if (row.vc_digest && row.vc_digest !== digest) throw new Error("Gjurma e kredencialit të ruajtur nuk përputhet");

    // 4. Anchor and read back. Skipped when the receipt was already saved.
    let receipt = row.receipt;
    if (!receipt) {
      const anchored = await anchor(row, pii, program, digest);
      const chain = deps.chain();
      receipt = {
        chainId: config.chainId,
        registry: chain.addresses().credentialRegistry,
        digest,
        transactionHash: anchored.transactionHash,
        blockNumber: anchored.blockNumber,
        blockHash: anchored.blockHash,
        anchoredAt: new Date(anchored.credential.issuedAt * 1000).toISOString().replace(/\.\d{3}Z$/, "Z"),
        institutionId: anchored.credential.institutionId,
        issuerAccount: anchored.credential.issuer,
      };
      await pool.query("UPDATE diplomas SET receipt = $2, credential_id = $3, updated_at = now() WHERE id = $1", [
        id,
        JSON.stringify(receipt),
        anchored.credentialId,
      ]);
      await writeAudit(actor, "diploma.anchored", id, {
        digest,
        credentialId: anchored.credentialId,
        transactionHash: receipt.transactionHash,
        blockNumber: receipt.blockNumber,
      });
    }

    // 5. Verification copy behind the QR, the PDF, write-once storage.
    const copyId = crypto.randomUUID();
    const { key, envelope: copyEnvelope } = await sealCopy(copyId, { vc, receipt });
    const verifyUrl = `${config.publicUrl}/v/${copyId}#k=${key}`;
    const pdf = await renderDiplomaPdf({ vc, receipt, verifyUrl });
    const pdfSha256 = sha256Hex(pdf);
    const year = pii.completionDate.slice(0, 4);
    const pdfPath = await storage.putOnce(
      `pdf/${year}/${id}-${Date.now().toString(36)}.pdf.enc`,
      envelope.encrypt(dek, Buffer.from(pdf), aad(id, "pdf")),
    );

    await withTx(pool, async (c) => {
      await c.query("INSERT INTO verification_copies (id, envelope) VALUES ($1, $2)", [copyId, JSON.stringify(copyEnvelope)]);
      const done = await c.query(
        `UPDATE diplomas SET status = 'issued', copy_id = $2, copy_key = $3, pdf_path = $4, pdf_sha256 = $5,
                last_error = NULL, issued_at = now(), updated_at = now()
          WHERE id = $1 AND status = 'issuing'`,
        [id, copyId, envelope.encrypt(dek, key, aad(id, "copy-key")), pdfPath, pdfSha256],
      );
      if (done.rowCount !== 1) throw new Error("Rasti ndryshoi gjatë lëshimit");
    });
    row = await loadDiploma(id);
    await writeAudit(actor, "diploma.issued", id, { copyId, pdfSha256, pdfPath, credentialId: Number(row.credential_id) });
  }

  async function runIssuance(id: string, actor: string) {
    try {
      await issue(id, actor);
    } catch (error) {
      const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
      await pool.query(
        "UPDATE diplomas SET status = 'failed', last_error = $2, updated_at = now() WHERE id = $1 AND status = 'issuing'",
        [id, message],
      );
      await writeAudit(actor, "diploma.issue_failed", id, { error: message }).catch(() => undefined);
      if (error instanceof HttpError && error.status === 503) throw error;
      throw new HttpError(502, `Lëshimi dështoi: ${message}`);
    }
  }

  /** Everything the pipeline needs, checked before a case is moved to "issuing". */
  function requireIssuanceReady() {
    required(deps.envelope, "Enkriptimi (envelope.ts)");
    required(deps.audit, "Auditimi (audit.ts)");
    required(deps.sealCopy, "Kopja e verifikimit (sealCopy)");
    required(deps.renderDiplomaPdf, "PDF-ja (renderDiplomaPdf)");
    deps.chain().addresses();
  }

  async function revoke(row: DiplomaRow, user: SessionUser, reason: unknown) {
    if (typeof reason !== "string" || !Object.hasOwn(REVOCATION_REASONS, reason)) {
      throw new HttpError(400, `Zgjidhni arsyen e revokimit: ${Object.keys(REVOCATION_REASONS).join(", ")}`);
    }
    if (!row.credential_id) throw new HttpError(409, "Diploma nuk ka kredencial në blockchain");
    required(deps.audit, "Auditimi (audit.ts)");
    const tx = await deps.chain().revoke(BigInt(row.credential_id), reason);
    const revocation = { reason, label: REVOCATION_REASONS[reason], by: actorName(user), ...tx };
    await move(row.id, "issued", "revoked", { revocation: JSON.stringify(revocation) });
    await writeAudit(actorName(user), "diploma.revoked", row.id, revocation);
  }

  return {
    loadDiploma,

    async performAction(id: string, user: SessionUser, action: Action, body: { reason?: unknown } = {}) {
      const row = await loadDiploma(id);
      if (!allowedActions(row.status, user.role, actionContext(row, user)).includes(action)) {
        throw new HttpError(403, "Ky veprim nuk lejohet për rolin tuaj në këtë fazë të rastit");
      }
      const actor = actorName(user);
      switch (action) {
        case "submit":
          required(deps.audit, "Auditimi (audit.ts)");
          await move(id, "received", "submitted", { submitted_by: user.id });
          return writeAudit(actor, "diploma.submitted", id);
        case "approve":
          if (row.status === "submitted") {
            required(deps.audit, "Auditimi (audit.ts)");
            await move(id, "submitted", "dean_approved", { dean_approved_by: user.id });
            return writeAudit(actor, "diploma.dean_approved", id);
          }
          requireIssuanceReady();
          await move(id, "dean_approved", "issuing", { rector_approved_by: user.id });
          await writeAudit(actor, "diploma.rector_approved", id);
          return runIssuance(id, actor);
        case "retry":
          requireIssuanceReady();
          await move(id, "failed", "issuing");
          await writeAudit(actor, "diploma.retry", id);
          return runIssuance(id, actor);
        case "reject": {
          const reason = typeof body.reason === "string" ? body.reason.trim() : "";
          if (!reason) throw new HttpError(400, "Shkruani arsyen e refuzimit");
          required(deps.audit, "Auditimi (audit.ts)");
          await move(id, row.status, "rejected", { rejection_reason: reason.slice(0, 500) });
          return writeAudit(actor, "diploma.rejected", id, { reason: reason.slice(0, 500) });
        }
        case "revoke":
          return revoke(row, user, body.reason);
      }
    },

    async listDiplomas(status?: string) {
      if (status !== undefined && !CASE_STATUSES.includes(status as CaseStatus)) throw new HttpError(400, "Status i panjohur");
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
          studentId: pii.student.studentId,
          programme: p?.name ?? r.program_code,
          level: p?.level ?? null,
          completionDate: pii.completionDate,
          status: r.status,
          updatedAt: r.updated_at,
        };
      });
    },

    async diplomaDetail(id: string, user: SessionUser) {
      const row = await loadDiploma(id);
      const dek = dataKey(row);
      const pii = readPii(row, dek);
      const p = await findProgram(row.program_code);
      const envelope = required(deps.envelope, "Enkriptimi (envelope.ts)");
      const copyKey = row.copy_key ? envelope.decrypt(dek, row.copy_key, aad(row.id, "copy-key")).toString("utf8") : null;
      const history = await auditHistory(row.id);
      return {
        id: row.id,
        semsRef: row.sems_ref,
        diplomaNumber: row.diploma_number,
        status: row.status,
        student: pii.student,
        ects: pii.ects,
        averageGrade: pii.averageGrade,
        completionDate: pii.completionDate,
        thesisTitle: pii.thesisTitle ?? null,
        programme: p
          ? {
              code: p.code,
              name: p.name,
              level: p.level,
              eqfLevel: p.eqf_level,
              faculty: p.faculty,
              degreeTitle: p.degree_title,
              requiredEcts: p.required_ects,
              accreditation: {
                agency: p.accreditation_agency,
                decision: p.accreditation_decision,
                from: dateOnly(p.accredited_from),
                until: dateOnly(p.accredited_until),
              },
            }
          : null,
        docHash: row.vc_digest,
        credentialId: row.credential_id === null ? null : Number(row.credential_id),
        receipt: row.receipt,
        revocation: row.revocation,
        rejectionReason: row.rejection_reason,
        lastError: row.last_error,
        verifyUrl: row.copy_id && copyKey ? `${config.publicUrl}/v/${row.copy_id}#k=${copyKey}` : null,
        pdfAvailable: Boolean(row.pdf_path),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        issuedAt: row.issued_at,
        copyId: row.copy_id,
        actions: allowedActions(row.status, user.role, actionContext(row, user)),
        revocationReasons: REVOCATION_REASONS,
        history,
      };
    },

    async diplomaPdf(id: string): Promise<{ pdf: Buffer; filename: string }> {
      const row = await loadDiploma(id);
      if (!row.pdf_path || !row.pdf_sha256) throw new HttpError(404, "PDF-ja nuk është krijuar ende");
      const envelope = required(deps.envelope, "Enkriptimi (envelope.ts)");
      const pdf = envelope.decrypt(dataKey(row), await storage.readStored(row.pdf_path), aad(id, "pdf"));
      if (sha256Hex(pdf) !== row.pdf_sha256) throw new HttpError(500, "Integriteti i PDF-së nuk u konfirmua");
      return { pdf, filename: `diploma-${row.diploma_number}.pdf` };
    },
  };
}

export type Issuance = ReturnType<typeof createIssuance>;
