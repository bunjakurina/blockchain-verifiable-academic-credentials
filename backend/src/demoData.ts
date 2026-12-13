// Demo data. Every person, student ID and accreditation decision here is fictional.
import type { Role } from "./auth";

export const DEMO_USERS: { email: string; fullName: string; role: Role; facultyCode: string | null }[] = [
  { email: "referenti@fiek.uni-pr.test", fullName: "Referenti i FIEK (demo)", role: "referent", facultyCode: "FIEK" },
  { email: "dekani@fiek.uni-pr.test", fullName: "Dekani i FIEK (demo)", role: "dean", facultyCode: "FIEK" },
  { email: "rektori@uni-pr.test", fullName: "Rektori i UP (demo)", role: "rector", facultyCode: null },
  { email: "admin@uni-pr.test", fullName: "Administratori i KADIS (demo)", role: "admin", facultyCode: null },
];

const FIEK = "Fakulteti i Inxhinierisë Elektrike dhe Kompjuterike";

export interface ProgramSeed {
  code: string;
  facultyCode: string;
  faculty: string;
  name: string;
  level: "Bachelor" | "Master" | "Doktoraturë";
  eqfLevel: number;
  requiredEcts: number;
  degreeTitle: string;
  decision: string;
  from: string;
  until: string;
}

export const PROGRAMS: ProgramSeed[] = [
  {
    code: "FIEK-BSC-IKS",
    facultyCode: "FIEK",
    faculty: FIEK,
    name: "Inxhinieri Kompjuterike dhe Softuerike",
    level: "Bachelor",
    eqfLevel: 6,
    requiredEcts: 180,
    degreeTitle: "Bachelor i Shkencave Inxhinierike (BSc) në Inxhinieri Kompjuterike dhe Softuerike",
    decision: "AKA-DEMO-2024/017",
    from: "2024-10-01",
    until: "2029-09-30",
  },
  {
    code: "FIEK-BSC-TEL",
    facultyCode: "FIEK",
    faculty: FIEK,
    name: "Telekomunikacion",
    level: "Bachelor",
    eqfLevel: 6,
    requiredEcts: 180,
    degreeTitle: "Bachelor i Shkencave Inxhinierike (BSc) në Telekomunikacion",
    decision: "AKA-DEMO-2023/044",
    from: "2023-10-01",
    until: "2028-09-30",
  },
  {
    code: "FIEK-BSC-EEN",
    facultyCode: "FIEK",
    faculty: FIEK,
    name: "Elektroenergjetikë",
    level: "Bachelor",
    eqfLevel: 6,
    requiredEcts: 180,
    degreeTitle: "Bachelor i Shkencave Inxhinierike (BSc) në Elektroenergjetikë",
    decision: "AKA-DEMO-2023/045",
    from: "2023-10-01",
    until: "2028-09-30",
  },
  {
    code: "FIEK-MSC-IKS",
    facultyCode: "FIEK",
    faculty: FIEK,
    name: "Inxhinieri Kompjuterike dhe Softuerike",
    level: "Master",
    eqfLevel: 7,
    requiredEcts: 120,
    degreeTitle: "Master i Shkencave Inxhinierike (MSc) në Inxhinieri Kompjuterike dhe Softuerike",
    decision: "AKA-DEMO-2024/018",
    from: "2024-10-01",
    until: "2029-09-30",
  },
  {
    code: "FIEK-BSC-PIL",
    facultyCode: "FIEK",
    faculty: FIEK,
    name: "Program pilot (demo, akreditim i skaduar)",
    level: "Bachelor",
    eqfLevel: 6,
    requiredEcts: 180,
    degreeTitle: "Bachelor (program pilot)",
    decision: "AKA-DEMO-2020/099",
    from: "2020-10-01",
    until: "2025-09-30",
  },
];

/** What SEMS sends when a student has finished all obligations. */
export interface SemsGraduation {
  semsRef: string;
  student: { studentId: string; givenName: string; familyName: string; birthDate: string; birthPlace: string };
  programCode: string;
  ectsCompleted: number;
  averageGrade: number;
  thesisTitle?: string;
  completionDate: string;
  allExamsPassed: boolean;
}

const GIVEN_NAMES = ["Albana", "Besart", "Dafina", "Egzon", "Fjolla", "Granit", "Hana", "Kushtrim", "Liridona", "Mentor", "Njomza", "Rron", "Shqipe", "Valon", "Vjosa", "Yll"];
const FAMILY_NAMES = ["Ahmeti", "Bytyqi", "Dervishi", "Halimi", "Ibrahimi", "Jashari", "Kastrati", "Limani", "Mustafa", "Osmani", "Rexhepi", "Sylejmani", "Tahiri", "Zeqiri"];
const PLACES = ["Prishtinë", "Prizren", "Pejë", "Gjilan", "Ferizaj", "Mitrovicë", "Gjakovë", "Vushtrri", "Podujevë"];
const THESES = [
  "Sistem për menaxhimin e energjisë në ndërtesa të mençura",
  "Analiza e sigurisë së aplikacioneve web me testim të automatizuar",
  "Optimizimi i rrjeteve optike në zona rurale",
  "Njohja e të folurit në gjuhën shqipe me rrjete neurale",
  "Monitorimi i cilësisë së ajrit me sensorë IoT",
];

/** A new fictional graduate with a unique SEMS reference, for trying the workflow again. */
export function randomGraduation(): SemsGraduation {
  const pick = <T>(items: T[]) => items[Math.floor(Math.random() * items.length)];
  const pad = (n: number) => String(n).padStart(2, "0");
  const program = pick(PROGRAMS.filter((p) => p.code !== "FIEK-BSC-PIL"));
  const birthYear = program.level === "Master" ? 2000 + Math.floor(Math.random() * 3) : 2003 + Math.floor(Math.random() * 2);
  return {
    semsRef: `SEMS-FIEK-2026-R${Date.now().toString(36).toUpperCase()}`,
    student: {
      studentId: `FIEK-2023-${1000 + Math.floor(Math.random() * 9000)}`,
      givenName: pick(GIVEN_NAMES),
      familyName: pick(FAMILY_NAMES),
      birthDate: `${birthYear}-${pad(1 + Math.floor(Math.random() * 12))}-${pad(1 + Math.floor(Math.random() * 28))}`,
      birthPlace: pick(PLACES),
    },
    programCode: program.code,
    ectsCompleted: program.requiredEcts + Math.floor(Math.random() * 4),
    averageGrade: Math.round((7 + Math.random() * 3) * 100) / 100,
    thesisTitle: pick(THESES),
    completionDate: `2026-07-${pad(10 + Math.floor(Math.random() * 6))}`,
    allExamsPassed: true,
  };
}

export const DEMO_GRADUATIONS: SemsGraduation[] = [
  {
    semsRef: "SEMS-FIEK-2026-0001",
    student: { studentId: "FIEK-2023-0117", givenName: "Arta", familyName: "Krasniqi", birthDate: "2004-04-15", birthPlace: "Prishtinë" },
    programCode: "FIEK-BSC-IKS",
    ectsCompleted: 180,
    averageGrade: 9.12,
    thesisTitle: "Verifikimi i diplomave me kredenciale të verifikueshme dhe blockchain",
    completionDate: "2026-07-10",
    allExamsPassed: true,
  },
  {
    semsRef: "SEMS-FIEK-2026-0002",
    student: { studentId: "FIEK-2023-0254", givenName: "Driton", familyName: "Berisha", birthDate: "2004-09-02", birthPlace: "Prizren" },
    programCode: "FIEK-BSC-TEL",
    ectsCompleted: 182,
    averageGrade: 8.47,
    thesisTitle: "Planifikimi i rrjeteve 5G në zona urbane",
    completionDate: "2026-07-12",
    allExamsPassed: true,
  },
  {
    semsRef: "SEMS-FIEK-2026-0003",
    student: { studentId: "FIEK-M-2024-0031", givenName: "Blerina", familyName: "Gashi", birthDate: "2001-01-20", birthPlace: "Pejë" },
    programCode: "FIEK-MSC-IKS",
    ectsCompleted: 120,
    averageGrade: 9.65,
    thesisTitle: "Zbulimi i anomalive në rrjete kompjuterike me mësim të thellë",
    completionDate: "2026-09-25",
    allExamsPassed: true,
  },
  {
    semsRef: "SEMS-FIEK-2026-0004",
    student: { studentId: "FIEK-2023-0388", givenName: "Ilir", familyName: "Hoxha", birthDate: "2003-11-08", birthPlace: "Gjilan" },
    programCode: "FIEK-BSC-EEN",
    ectsCompleted: 180,
    averageGrade: 7.86,
    thesisTitle: "Integrimi i energjisë diellore në rrjetin e shpërndarjes",
    completionDate: "2026-07-15",
    allExamsPassed: true,
  },
  {
    semsRef: "SEMS-FIEK-2026-0005",
    student: { studentId: "FIEK-2023-0412", givenName: "Era", familyName: "Morina", birthDate: "2004-06-30", birthPlace: "Ferizaj" },
    programCode: "FIEK-BSC-IKS",
    ectsCompleted: 181,
    averageGrade: 8.93,
    thesisTitle: "Aplikacion mobil për transportin publik në Prishtinë",
    completionDate: "2026-07-10",
    allExamsPassed: true,
  },
  {
    semsRef: "SEMS-FIEK-2026-0006",
    student: { studentId: "FIEK-2022-0599", givenName: "Gent", familyName: "Shala", birthDate: "2003-03-12", birthPlace: "Mitrovicë" },
    programCode: "FIEK-BSC-PIL",
    ectsCompleted: 180,
    averageGrade: 8.1,
    completionDate: "2026-07-14",
    allExamsPassed: true,
  },
  {
    semsRef: "SEMS-FIEK-2026-0007",
    student: { studentId: "FIEK-2023-0630", givenName: "Lirie", familyName: "Kelmendi", birthDate: "2004-12-01", birthPlace: "Gjakovë" },
    programCode: "FIEK-BSC-IKS",
    ectsCompleted: 172,
    averageGrade: 8.75,
    completionDate: "2026-07-10",
    allExamsPassed: true,
  },
];
