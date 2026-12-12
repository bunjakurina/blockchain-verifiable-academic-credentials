// SEMS connector: validates what the student information system sends and opens a diploma
// case. Checks: programme exists, AKA accreditation valid on the completion date, enough
// ECTS, grade within 6-10, all exams passed, plausible personal data.
import crypto from "node:crypto";
import { appendAudit } from "./audit";
import { type Db, pool, withTx } from "./db";
import type { SemsGraduation } from "./demoData";
import { aad, encrypt, newDataKey } from "./envelope";

export interface ProgramRow {
  code: string;
  faculty_code: string;
  faculty: string;
  name: string;
  level: "Bachelor" | "Master" | "Doktoraturë";
  eqf_level: number;
  required_ects: number;
  degree_title: string;
  accreditation_decision: string;
  accredited_from: string;
  accredited_until: string;
}

/** Personal and academic data of a case; stored only encrypted. */
export interface StoredPii {
  student: SemsGraduation["student"];
  ects: number;
  averageGrade: number;
  thesisTitle?: string;
  completionDate: string;
}

export async function getProgram(code: string, client: Pick<Db, "query"> = pool): Promise<ProgramRow | undefined> {
  const { rows } = await client.query<ProgramRow>("SELECT * FROM programs WHERE code = $1", [code]);
  return rows[0];
}

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const text = (v: unknown, max = 120) => typeof v === "string" && v.trim().length > 0 && v.length <= max;

export async function validateGraduation(input: unknown): Promise<{ errors: string[]; graduation?: SemsGraduation; program?: ProgramRow }> {
  const g = input as SemsGraduation;
  const errors: string[] = [];
  if (!g || typeof g !== "object") return { errors: ["Kërkesa duhet të jetë objekt JSON"] };
  if (!text(g.semsRef, 64)) errors.push("semsRef mungon");
  const s = g.student ?? ({} as SemsGraduation["student"]);
  if (!text(s.studentId, 40)) errors.push("ID e studentit mungon");
  if (!text(s.givenName) || !text(s.familyName)) errors.push("Emri ose mbiemri mungon");
  if (!text(s.birthPlace)) errors.push("Vendi i lindjes mungon");
  if (!isDate(s.birthDate)) errors.push("Data e lindjes është e pavlefshme");
  if (!isDate(g.completionDate)) errors.push("Data e diplomimit është e pavlefshme");
  else if (Date.parse(g.completionDate) > Date.now()) errors.push("Data e diplomimit është në të ardhmen");
  if (isDate(s.birthDate) && isDate(g.completionDate) && Date.parse(g.completionDate) - Date.parse(s.birthDate) < 16 * 365.25 * 864e5) {
    errors.push("Data e lindjes nuk përputhet me diplomimin");
  }
  if (typeof g.averageGrade !== "number" || g.averageGrade < 6 || g.averageGrade > 10) errors.push("Nota mesatare duhet të jetë ndërmjet 6 dhe 10");
  if (!Number.isInteger(g.ectsCompleted) || g.ectsCompleted < 0) errors.push("ECTS të pavlefshme");
  if (g.allExamsPassed !== true) errors.push("Sipas SEMS studenti ka provime të pakaluara");
  if (g.thesisTitle !== undefined && !text(g.thesisTitle, 300)) errors.push("Titulli i temës është i pavlefshëm");

  const program = text(g.programCode, 40) ? await getProgram(g.programCode) : undefined;
  if (!program) errors.push(`Programi ${g.programCode ?? "?"} nuk gjendet në regjistrin e programeve`);
  else {
    if (Number.isInteger(g.ectsCompleted) && g.ectsCompleted < program.required_ects) {
      errors.push(`ECTS të pamjaftueshme: ${g.ectsCompleted} nga ${program.required_ects} të kërkuara`);
    }
    if (isDate(g.completionDate) && (g.completionDate < program.accredited_from || g.completionDate > program.accredited_until)) {
      errors.push(`Programi nuk ishte i akredituar nga AKA më ${g.completionDate} (akreditimi ${program.accredited_from} deri ${program.accredited_until})`);
    }
  }
  return errors.length ? { errors } : { errors, graduation: g, program };
}

export type IntakeResult =
  | { status: "created"; id: string; diplomaNumber: string }
  | { status: "duplicate"; id: string; diplomaNumber: string }
  | { status: "rejected"; errors: string[] };

export async function intakeGraduation(input: unknown, actor: string): Promise<IntakeResult> {
  const semsRef = (input as SemsGraduation)?.semsRef;
  if (typeof semsRef === "string") {
    const dup = await pool.query<{ id: string; diploma_number: string }>("SELECT id, diploma_number FROM diplomas WHERE sems_ref = $1", [semsRef]);
    if (dup.rows[0]) return { status: "duplicate", id: dup.rows[0].id, diplomaNumber: dup.rows[0].diploma_number };
  }
  const { errors, graduation: g, program } = await validateGraduation(input);
  if (!g || !program) {
    await withTx((c) => appendAudit(c, actor, "sems.rejected", null, { semsRef: semsRef ?? null, errors }));
    return { status: "rejected", errors };
  }
  const id = crypto.randomUUID();
  const { dek, wrapped } = newDataKey();
  const pii: StoredPii = {
    student: {
      studentId: g.student.studentId.trim(),
      givenName: g.student.givenName.trim(),
      familyName: g.student.familyName.trim(),
      birthDate: g.student.birthDate,
      birthPlace: g.student.birthPlace.trim(),
    },
    ects: g.ectsCompleted,
    averageGrade: Math.round(g.averageGrade * 100) / 100,
    thesisTitle: g.thesisTitle?.trim(),
    completionDate: g.completionDate,
  };
  return withTx(async (c) => {
    const seq = await c.query<{ n: string }>("SELECT nextval('diploma_number_seq') AS n");
    const diplomaNumber = `${program.faculty_code}-${g.completionDate.slice(0, 4)}-${seq.rows[0].n.padStart(6, "0")}`;
    await c.query(
      `INSERT INTO diplomas (id, sems_ref, diploma_number, program_code, faculty_code, status, wrapped_dek, pii)
       VALUES ($1, $2, $3, $4, $5, 'received', $6, $7)`,
      [id, g.semsRef, diplomaNumber, program.code, program.faculty_code, wrapped, encrypt(dek, JSON.stringify(pii), aad(id, "pii"))],
    );
    await appendAudit(c, actor, "sems.received", id, { semsRef: g.semsRef, diplomaNumber, program: program.code });
    return { status: "created" as const, id, diplomaNumber };
  });
}
