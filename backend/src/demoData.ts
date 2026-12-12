// Demo data for the SEMS connector. Owner: Rina.
// Every programme, person, student ID and accreditation decision here is fictional.

import type { ProgramRow, SemsGraduation } from "./sems.ts";

const FACULTY = "Fakulteti i Inxhinierisë Elektrike dhe Kompjuterike";
const AGENCY = "Agjencia Demo e Akreditimit";

/** Three fictional programmes. Telekomunikacion's accreditation ended on 2025-09-30. */
export const DEMO_PROGRAMS: readonly ProgramRow[] = [
  {
    code: "FIEK-BSC-SK",
    faculty_code: "FIEK",
    faculty: FACULTY,
    name: "Shkenca Kompjuterike",
    level: "Bachelor",
    eqf_level: 6,
    required_ects: 180,
    degree_title: "Bachelor i Shkencave (BSc) në Shkenca Kompjuterike",
    accreditation_agency: AGENCY,
    accreditation_decision: "ADA-DEMO-2023/011",
    accredited_from: "2023-10-01",
    accredited_until: "2028-09-30",
  },
  {
    code: "FIEK-MSC-SK",
    faculty_code: "FIEK",
    faculty: FACULTY,
    name: "Shkenca Kompjuterike",
    level: "Master",
    eqf_level: 7,
    required_ects: 120,
    degree_title: "Master i Shkencave (MSc) në Shkenca Kompjuterike",
    accreditation_agency: AGENCY,
    accreditation_decision: "ADA-DEMO-2024/007",
    accredited_from: "2024-10-01",
    accredited_until: "2029-09-30",
  },
  {
    code: "FIEK-BSC-TEL",
    faculty_code: "FIEK",
    faculty: FACULTY,
    name: "Telekomunikacion",
    level: "Bachelor",
    eqf_level: 6,
    required_ects: 180,
    degree_title: "Bachelor i Shkencave Inxhinierike (BSc) në Telekomunikacion",
    accreditation_agency: AGENCY,
    accreditation_decision: "ADA-DEMO-2020/032",
    accredited_from: "2020-10-01",
    accredited_until: "2025-09-30",
  },
];

/**
 * Seven fictional graduates, A001 to A007. A001-A005 are valid.
 * A006 graduated after Telekomunikacion's accreditation ended. A007 has too few ECTS.
 */
export const DEMO_GRADUATIONS: readonly SemsGraduation[] = [
  graduate("A001", "Albina", "Krasniqi", "2003-04-12", "Prishtinë", "FIEK-BSC-SK", 180, 9.12, "2026-07-03"),
  graduate("A002", "Driton", "Berisha", "2002-11-05", "Prizren", "FIEK-BSC-SK", 184, 8.47, "2026-07-03"),
  graduate("A003", "Elira", "Gashi", "2000-02-20", "Pejë", "FIEK-MSC-SK", 120, 9.6, "2026-09-18", "Verifikimi i diplomave me blockchain privat"),
  graduate("A004", "Faton", "Hoxha", "2001-08-30", "Gjakovë", "FIEK-MSC-SK", 122, 8.05, "2026-09-18", "Sistemet e rekomandimit për bibliotekat"),
  graduate("A005", "Genta", "Morina", "2002-06-14", "Mitrovicë", "FIEK-BSC-TEL", 180, 8.9, "2025-07-04"),
  graduate("A006", "Hekuran", "Shala", "2003-01-09", "Ferizaj", "FIEK-BSC-TEL", 181, 7.84, "2026-07-03"),
  graduate("A007", "Ilirjana", "Rexhepi", "2003-03-27", "Gjilan", "FIEK-BSC-SK", 170, 8.21, "2026-07-03"),
];

function graduate(
  studentId: string,
  givenName: string,
  familyName: string,
  birthDate: string,
  birthPlace: string,
  programCode: string,
  ectsCompleted: number,
  averageGrade: number,
  completionDate: string,
  thesisTitle?: string,
): SemsGraduation {
  return {
    semsRef: `SEMS-DEMO-${studentId}`,
    student: { studentId, givenName, familyName, birthDate, birthPlace },
    programCode,
    ectsCompleted,
    averageGrade,
    completionDate,
    allExamsPassed: true,
    ...(thesisTitle ? { thesisTitle } : {}),
  };
}
