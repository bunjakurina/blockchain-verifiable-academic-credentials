export type Tone = "neutral" | "info" | "warn" | "ok" | "bad";

export const STATUS: Record<string, { label: string; tone: Tone }> = {
  received: { label: "Pranuar nga SEMS", tone: "neutral" },
  submitted: { label: "Te dekani", tone: "info" },
  dean_approved: { label: "Te rektori", tone: "info" },
  issuing: { label: "Në lëshim", tone: "warn" },
  issued: { label: "Lëshuar", tone: "ok" },
  rejected: { label: "Refuzuar", tone: "bad" },
  revoked: { label: "Revokuar", tone: "bad" },
  failed: { label: "Lëshimi dështoi", tone: "bad" },
};

export const ROLE: Record<string, string> = {
  referent: "Referent i FIEK",
  dean: "Dekan i FIEK",
  rector: "Rektor i UP",
  admin: "Administrator i KADIS",
};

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

export const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: "", label: "Të gjitha" },
  { value: "received", label: "Të reja" },
  { value: "submitted", label: "Te dekani" },
  { value: "dean_approved", label: "Te rektori" },
  { value: "issued", label: "Të lëshuara" },
  { value: "revoked", label: "Të revokuara" },
  { value: "rejected", label: "Të refuzuara" },
  { value: "failed", label: "Të dështuara" },
];

/** What each role is expected to do next, for the dashboard hint. */
export const ROLE_QUEUE: Record<string, { status: string; one: string; many: string }> = {
  referent: { status: "received", one: "rast të ri nga SEMS për ta kontrolluar", many: "raste të reja nga SEMS për t'i kontrolluar" },
  dean: { status: "submitted", one: "diplomë që pret miratimin e dekanit", many: "diploma që presin miratimin e dekanit" },
  rector: {
    status: "dean_approved",
    one: "diplomë që pret miratimin përfundimtar dhe lëshimin",
    many: "diploma që presin miratimin përfundimtar dhe lëshimin",
  },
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

export const shortHex = (hex: string, keep = 10) => (hex.length > keep * 2 + 2 ? `${hex.slice(0, keep)}…${hex.slice(-6)}` : hex);
