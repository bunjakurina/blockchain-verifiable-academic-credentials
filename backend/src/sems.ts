// SEMS connector: validates what the student information system sends and opens a diploma case
// with status "received". Owner: Rina.
// Checks: required fields, the programme exists, the completion date falls inside the programme's
// accreditation window, and the student has at least the programme's required ECTS.

import crypto from "node:crypto";

export type DegreeLevel = "Bachelor" | "Master" | "Doktoraturë";

/** A row of the programs table (backend/src/sql/diplomas.sql). */
export interface ProgramRow {
  code: string;
  faculty_code: string;
  faculty: string;
  name: string;
  level: DegreeLevel;
  eqf_level: number;
  required_ects: number;
  degree_title: string;
  accreditation_agency: string;
  accreditation_decision: string;
  /** "YYYY-MM-DD" */
  accredited_from: string;
  /** "YYYY-MM-DD" */
  accredited_until: string;
}

/** What SEMS sends for a student who has finished their studies (POST /api/sems/graduations). */
export interface SemsGraduation {
  semsRef: string;
  student: {
    studentId: string;
    givenName: string;
    familyName: string;
    birthDate: string;
    birthPlace: string;
  };
  programCode: string;
  ectsCompleted: number;
  averageGrade: number;
  completionDate: string;
  allExamsPassed: boolean;
  thesisTitle?: string;
}

/** Personal and academic data of a case. Stored only encrypted, in diplomas.pii. */
export interface StoredPii {
  student: SemsGraduation["student"];
  /** Hex salt for studentIdHash = keccak256(salt || studentId). Never leaves the database. */
  studentIdSalt: string;
  ects: number;
  averageGrade: number;
  completionDate: string;
  thesisTitle?: string;
}

// TODO(#34): replace this interface with `import { aad, encrypt, newDataKey } from "./envelope.ts"`
// once Shefket's envelope module is merged. Same names and signatures as in that module.
export interface Envelope {
  /** A fresh random data key, and the same key wrapped by the master key. */
  newDataKey(): { dek: Buffer; wrapped: Buffer };
  /** AES-256-GCM with additional data that ties the ciphertext to its record and purpose. */
  encrypt(dek: Buffer, data: Buffer | string, additionalData: string): Buffer;
}

/** Additional data for a ciphertext of diploma `id`, as in envelope.ts. */
export const aad = (id: string, purpose: string) => `${id}:${purpose}`;

export interface Query {
  query<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: R[] }>;
}

export type FindProgram = (code: string) => Promise<ProgramRow | undefined>;

export function programFinder(db: Query): FindProgram {
  return async (code) => {
    const { rows } = await db.query<ProgramRow>("SELECT * FROM programs WHERE code = $1", [code]);
    return rows[0];
  };
}

const isDate = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isText = (v: unknown, max = 120): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const today = () => new Date().toISOString().slice(0, 10);

/** "YYYY-MM-DD" from a DATE column, whether the driver gives a string or a Date. */
export function dateOnly(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

export interface Validation {
  errors: string[];
  graduation?: SemsGraduation;
  program?: ProgramRow;
}

/** Returns the reasons the case cannot become a diploma. An empty list means it is valid. */
export async function validateGraduation(input: unknown, findProgram: FindProgram, now: string = today()): Promise<Validation> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { errors: ["Kërkesa duhet të jetë objekt JSON"] };
  const g = input as Partial<SemsGraduation>;
  const s = (g.student && typeof g.student === "object" ? g.student : {}) as Partial<SemsGraduation["student"]>;
  const errors: string[] = [];

  if (!isText(g.semsRef, 64)) errors.push("semsRef mungon");
  if (!isText(s.studentId, 40)) errors.push("studentId mungon");
  if (!isText(s.givenName)) errors.push("givenName mungon");
  if (!isText(s.familyName)) errors.push("familyName mungon");
  if (!isText(s.birthPlace)) errors.push("birthPlace mungon");
  if (!isDate(s.birthDate)) errors.push("birthDate duhet të jetë data YYYY-MM-DD");
  if (!isDate(g.completionDate)) errors.push("completionDate duhet të jetë data YYYY-MM-DD");
  else if (g.completionDate > now) errors.push("completionDate është në të ardhmen");
  if (typeof g.averageGrade !== "number" || g.averageGrade < 6 || g.averageGrade > 10) {
    errors.push("averageGrade duhet të jetë ndërmjet 6 dhe 10");
  }
  if (!Number.isInteger(g.ectsCompleted) || (g.ectsCompleted as number) < 0) errors.push("ectsCompleted duhet të jetë numër i plotë");
  if (g.allExamsPassed !== true) errors.push("Sipas SEMS studenti ka provime të pakaluara");
  if (g.thesisTitle !== undefined && !isText(g.thesisTitle, 300)) errors.push("thesisTitle është i pavlefshëm");

  const program = isText(g.programCode, 40) ? await findProgram(g.programCode) : undefined;
  if (!program) {
    errors.push(`Programi ${isText(g.programCode, 40) ? g.programCode : "?"} nuk gjendet në regjistrin e programeve`);
  } else {
    if (Number.isInteger(g.ectsCompleted) && (g.ectsCompleted as number) < program.required_ects) {
      errors.push(`ECTS të pamjaftueshme: ${g.ectsCompleted} nga ${program.required_ects} të kërkuara`);
    }
    const from = dateOnly(program.accredited_from);
    const until = dateOnly(program.accredited_until);
    if (isDate(g.completionDate) && (g.completionDate < from || g.completionDate > until)) {
      errors.push(`Programi nuk ishte i akredituar më ${g.completionDate} (akreditimi ${from} deri ${until})`);
    }
  }

  return errors.length ? { errors } : { errors, graduation: g as SemsGraduation, program };
}

export type IntakeResult =
  | { status: "created"; id: string; diplomaNumber: string }
  | { status: "duplicate"; id: string; diplomaNumber: string }
  | { status: "rejected"; errors: string[] };

interface CaseRow {
  id: string;
  diploma_number: string;
}

async function existingCase(db: Query, semsRef: string): Promise<CaseRow | undefined> {
  const { rows } = await db.query<CaseRow>("SELECT id, diploma_number FROM diplomas WHERE sems_ref = $1", [semsRef]);
  return rows[0];
}

/**
 * Opens a diploma case with status "received". The personal data is encrypted with a fresh data key.
 * A semsRef that already has a case returns that case, so SEMS may safely send the same case again.
 */
export async function intakeGraduation(
  input: unknown,
  db: Query,
  envelope: Envelope,
  now: string = today(),
): Promise<IntakeResult> {
  const semsRef = (input as Partial<SemsGraduation> | null)?.semsRef;
  if (isText(semsRef, 64)) {
    const dup = await existingCase(db, semsRef);
    if (dup) return { status: "duplicate", id: dup.id, diplomaNumber: dup.diploma_number };
  }

  const { errors, graduation: g, program } = await validateGraduation(input, programFinder(db), now);
  if (!g || !program) return { status: "rejected", errors };
  // TODO(#34): append "sems.received" / "sems.rejected" to the audit log once audit.ts is merged.

  const id = crypto.randomUUID();
  const pii: StoredPii = {
    student: {
      studentId: g.student.studentId.trim(),
      givenName: g.student.givenName.trim(),
      familyName: g.student.familyName.trim(),
      birthDate: g.student.birthDate,
      birthPlace: g.student.birthPlace.trim(),
    },
    studentIdSalt: crypto.randomBytes(32).toString("hex"),
    ects: g.ectsCompleted,
    averageGrade: Math.round(g.averageGrade * 100) / 100,
    completionDate: g.completionDate,
    ...(g.thesisTitle ? { thesisTitle: g.thesisTitle.trim() } : {}),
  };
  const { dek, wrapped } = envelope.newDataKey();
  const encryptedPii = envelope.encrypt(dek, JSON.stringify(pii), aad(id, "pii"));
  dek.fill(0);

  // One statement: the diploma number comes from the sequence, and a concurrent intake of the
  // same semsRef ends in ON CONFLICT instead of a second case.
  const { rows } = await db.query<CaseRow>(
    `INSERT INTO diplomas (id, sems_ref, diploma_number, program_code, faculty_code, status, wrapped_dek, pii)
     VALUES ($1, $2, $3 || '-' || $4 || '-' || lpad(nextval('diploma_number_seq')::text, 6, '0'), $5, $3, 'received', $6, $7)
     ON CONFLICT (sems_ref) DO NOTHING
     RETURNING id, diploma_number`,
    [id, g.semsRef, program.faculty_code, g.completionDate.slice(0, 4), program.code, wrapped, encryptedPii],
  );
  if (rows[0]) return { status: "created", id: rows[0].id, diplomaNumber: rows[0].diploma_number };

  const dup = await existingCase(db, g.semsRef);
  if (!dup) throw new Error(`Rasti ${g.semsRef} nuk u ruajt`);
  return { status: "duplicate", id: dup.id, diplomaNumber: dup.diploma_number };
}

/** Inserts or updates the demo programmes. Used only when DEMO_MODE is on. */
export async function seedPrograms(db: Query, programs: readonly ProgramRow[]): Promise<number> {
  for (const p of programs) {
    await db.query(
      `INSERT INTO programs (code, faculty_code, faculty, name, level, eqf_level, required_ects, degree_title,
                             accreditation_agency, accreditation_decision, accredited_from, accredited_until)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (code) DO UPDATE SET
         faculty_code = EXCLUDED.faculty_code, faculty = EXCLUDED.faculty, name = EXCLUDED.name,
         level = EXCLUDED.level, eqf_level = EXCLUDED.eqf_level, required_ects = EXCLUDED.required_ects,
         degree_title = EXCLUDED.degree_title, accreditation_agency = EXCLUDED.accreditation_agency,
         accreditation_decision = EXCLUDED.accreditation_decision,
         accredited_from = EXCLUDED.accredited_from, accredited_until = EXCLUDED.accredited_until`,
      [
        p.code, p.faculty_code, p.faculty, p.name, p.level, p.eqf_level, p.required_ects, p.degree_title,
        p.accreditation_agency, p.accreditation_decision, p.accredited_from, p.accredited_until,
      ],
    );
  }
  return programs.length;
}
