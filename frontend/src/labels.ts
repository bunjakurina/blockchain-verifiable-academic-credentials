// Albanian labels shared by every page. Field and status names stay in English, as on the API.

export type Tone = "neutral" | "info" | "warn" | "ok" | "bad";

export interface StatusLabel {
  label: string;
  tone: Tone;
}

/** Status of a diploma case in the backend approval workflow (docs/state-machine.md). */
export type CaseStatus =
  | "received"
  | "submitted"
  | "dean_approved"
  | "issuing"
  | "issued"
  | "rejected"
  | "revoked"
  | "failed";

export const CASE_STATUS: Record<CaseStatus, StatusLabel> = {
  received: { label: "Pranuar nga SEMS", tone: "neutral" },
  submitted: { label: "Te dekani", tone: "info" },
  dean_approved: { label: "Te rektori", tone: "info" },
  issuing: { label: "Në lëshim", tone: "warn" },
  issued: { label: "Lëshuar", tone: "ok" },
  rejected: { label: "Refuzuar", tone: "bad" },
  revoked: { label: "Revokuar", tone: "bad" },
  failed: { label: "Lëshimi dështoi", tone: "bad" },
};

/** CredentialStatus in CredentialRegistry: None 0, Issued 1, Active 2, Suspended 3, Revoked 4, Expired 5. */
export const CREDENTIAL_STATUS: Record<number, StatusLabel> = {
  0: { label: "Nuk ekziston", tone: "neutral" },
  1: { label: "Lëshuar", tone: "ok" },
  2: { label: "Aktiv", tone: "ok" },
  3: { label: "Pezulluar", tone: "warn" },
  4: { label: "Revokuar", tone: "bad" },
  5: { label: "Skaduar", tone: "warn" },
};

export const ROLE: Record<string, string> = {
  referent: "Referent",
  dean: "Dekan",
  rector: "Rektor",
  admin: "Administrator",
};

/** Label for a case status (string) or an on-chain credential status (number). Unknown values fall back to themselves. */
export function statusLabel(status: string | number): StatusLabel {
  if (typeof status === "number") {
    return CREDENTIAL_STATUS[status] ?? { label: `Status ${status}`, tone: "neutral" };
  }
  return CASE_STATUS[status as CaseStatus] ?? { label: status, tone: "neutral" };
}

export const AUDIT_ACTIONS: Record<string, string> = {
  "sems.received": "U pranua nga lidhësi SEMS",
  "sems.rejected": "Lidhësi SEMS e refuzoi",
  "diploma.submitted": "Referenti e dërgoi te dekani",
  "diploma.dean_approved": "Dekani e miratoi",
  "diploma.rector_approved": "Rektori e miratoi",
  "diploma.sealed": "U vulos elektronikisht (ecdsa-jcs-2019)",
  "diploma.anchored": "U ankorua në blockchain",
  "diploma.issued": "U lëshua: PDF-ja dhe kopja e verifikimit",
  "diploma.issue_failed": "Lëshimi dështoi",
  "diploma.retry": "Lëshimi u rinis",
  "diploma.rejected": "U refuzua",
  "diploma.revoked": "U revokua në blockchain",
  "diploma.pdf_downloaded": "U shkarkua PDF-ja",
  "auth.login": "Hyrje në sistem",
};

export const fmtDate = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
};
export const fmtDateTime = (value: string | number | Date) => {
  const d = new Date(value);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
