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
