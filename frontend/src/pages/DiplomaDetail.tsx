// One diploma case for staff: the decrypted data, the approval steps, the audit history and
// the actions this user may take (the server decides them with allowedActions). Owner: Rina.
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { RequireUser, useAuth } from "../auth";
import { StatusBadge } from "../components/StatusBadge";
import type { CaseStatus } from "../labels";
import { formatDate } from "./Dashboard";
import "./pages.css";
import "./staff.css";

type Action = "submit" | "approve" | "reject" | "retry" | "revoke";

interface Receipt {
  chainId: number;
  registry: string;
  digest: string;
  transactionHash: string;
  blockNumber: number;
  anchoredAt: string;
}

interface Revocation {
  reason: string;
  label?: string;
  by?: string;
  transactionHash: string;
  blockNumber: number;
  revokedAt: number;
}

interface HistoryEntry {
  at: string;
  actor: string;
  action: string;
  details: Record<string, unknown>;
}

interface Detail {
  id: string;
  semsRef: string;
  diplomaNumber: string;
  status: CaseStatus;
  student: { studentId: string; givenName: string; familyName: string; birthDate: string; birthPlace?: string };
  ects: number;
  averageGrade: number;
  completionDate: string;
  thesisTitle: string | null;
  programme: {
    code: string;
    name: string;
    level: string;
    eqfLevel: number;
    faculty: string;
    degreeTitle: string;
    requiredEcts: number;
    accreditation: { agency: string | null; decision: string; from: string; until: string };
  } | null;
  docHash: string | null;
  credentialId: number | null;
  receipt: Receipt | null;
  revocation: Revocation | null;
  rejectionReason: string | null;
  lastError: string | null;
  verifyUrl: string | null;
  copyId: string | null;
  pdfAvailable: boolean;
  actions: Action[];
  revocationReasons: Record<string, string>;
  history: HistoryEntry[];
}

const STEPS: { status: CaseStatus; label: string }[] = [
  { status: "received", label: "Pranuar nga SEMS" },
  { status: "submitted", label: "Dërguar te dekani" },
  { status: "dean_approved", label: "Miratuar nga dekani" },
  { status: "issuing", label: "Miratuar nga rektori, në lëshim" },
  { status: "issued", label: "Lëshuar dhe ankoruar në blockchain" },
];

const AUDIT_ACTIONS: Record<string, string> = {
  "sems.received": "U pranua nga SEMS",
  "diploma.submitted": "U dërgua te dekani",
  "diploma.dean_approved": "U miratua nga dekani",
  "diploma.rector_approved": "U miratua nga rektori",
  "diploma.sealed": "Kredenciali u vulos",
  "diploma.anchored": "U ankorua në blockchain",
  "diploma.issued": "Diploma u lëshua",
  "diploma.issue_failed": "Lëshimi dështoi",
  "diploma.retry": "U provua sërish lëshimi",
  "diploma.rejected": "U refuzua",
  "diploma.revoked": "U revokua",
  "diploma.pdf_downloaded": "U shkarkua PDF-ja",
};

function formatDateTime(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const d = typeof value === "number" ? new Date(value * 1000) : new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString("sq-AL");
}

function historyNote(h: HistoryEntry): string | null {
  const d = h.details;
  if (typeof d.label === "string") return d.label;
  if (typeof d.reason === "string") return d.reason;
  if (typeof d.error === "string") return d.error;
  if (typeof d.blockNumber === "number") return `blloku #${d.blockNumber}`;
  return null;
}

/** Index of the case in STEPS; failed sits at the issuing step, revoked after issued. */
function stepIndex(status: CaseStatus): number {
  if (status === "failed") return 3;
  if (status === "revoked") return STEPS.length;
  return STEPS.findIndex((s) => s.status === status);
}

export function DiplomaDetail() {
  return (
    <RequireUser>
      <DiplomaDetailPage />
    </RequireUser>
  );
}

function DiplomaDetailPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [dialog, setDialog] = useState<"reject" | "revoke" | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [revokeReason, setRevokeReason] = useState("");

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        setD(await api<Detail>(`/api/diplomas/${encodeURIComponent(id)}`, { signal }));
        setError(null);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      }
    },
    [id],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    void load(ctrl.signal);
    return () => ctrl.abort();
  }, [load]);

  async function act(action: Action, body?: { reason: string }) {
    setBusy(action);
    setError(null);
    try {
      setD(await api<Detail>(`/api/diplomas/${encodeURIComponent(id)}/${action}`, { method: "POST", body: body ?? {} }));
      setDialog(null);
    } catch (e) {
      setError((e as Error).message);
      // The case may have moved (for example to "failed"), so show the server's view.
      await load();
    } finally {
      setBusy(null);
    }
  }

  if (!d) {
    return (
      <>
        <p className="small">
          <Link to="/staf">← Diplomat</Link>
        </p>
        {error ? <div className="alert alert-bad">{error}</div> : <div className="card muted">Po ngarkohet rasti…</div>}
      </>
    );
  }

  const p = d.programme;
  const can = (a: Action) => d.actions.includes(a);
  const reasons = Object.entries(d.revocationReasons);
  const current = stepIndex(d.status);
  const isRector = user?.role === "rector";

  return (
    <>
      <div className="page-head">
        <div>
          <p className="small">
            <Link to="/staf">← Diplomat</Link>
          </p>
          <h1>
            {d.student.givenName} {d.student.familyName}
          </h1>
          <p className="muted">
            <span className="mono">{d.diplomaNumber}</span> · Ref. {d.semsRef} · <StatusBadge status={d.status} />
          </p>
        </div>
      </div>

      {error && <div className="alert alert-bad">{error}</div>}
      {busy === "approve" && isRector && (
        <div className="alert alert-info">
          Po ndërtohet kredenciali, po vuloset, po ankorohet në blockchain dhe po krijohet PDF-ja…
        </div>
      )}

      <div className="layout-detail">
        <div>
          <div className="card">
            <h3>Të dhënat e diplomës</h3>
            <dl className="kv">
              <dt>Studenti</dt>
              <dd>
                {d.student.givenName} {d.student.familyName} (ID {d.student.studentId})
              </dd>
              <dt>Lindur</dt>
              <dd>
                {formatDate(d.student.birthDate)}
                {d.student.birthPlace && <>, {d.student.birthPlace}</>}
              </dd>
              {p && (
                <>
                  <dt>Fakulteti</dt>
                  <dd>{p.faculty}</dd>
                  <dt>Programi</dt>
                  <dd>
                    {p.name} · {p.level} (EQF {p.eqfLevel})
                  </dd>
                  <dt>Titulli</dt>
                  <dd>{p.degreeTitle}</dd>
                </>
              )}
              <dt>ECTS</dt>
              <dd>
                {d.ects}
                {p && <> (kërkohen {p.requiredEcts})</>}
              </dd>
              <dt>Nota mesatare</dt>
              <dd>{d.averageGrade.toFixed(2).replace(".", ",")}</dd>
              {d.thesisTitle && (
                <>
                  <dt>Tema</dt>
                  <dd>{d.thesisTitle}</dd>
                </>
              )}
              <dt>Diplomuar më</dt>
              <dd>{formatDate(d.completionDate)}</dd>
              {p && (
                <>
                  <dt>Akreditimi</dt>
                  <dd>
                    {p.accreditation.agency && <>{p.accreditation.agency}, </>}
                    {p.accreditation.decision}, {formatDate(p.accreditation.from)} deri {formatDate(p.accreditation.until)}
                  </dd>
                </>
              )}
            </dl>
          </div>

          {d.receipt && (
            <div className="card">
              <h3>Diploma e lëshuar</h3>
              <div className="actions">
                {d.pdfAvailable && (
                  <a className="btn btn-primary" href={`/api/diplomas/${d.id}/pdf`}>
                    Shkarko PDF-në
                  </a>
                )}
                {d.verifyUrl && (
                  <a className="btn btn-ghost" href={d.verifyUrl} target="_blank" rel="noreferrer">
                    Hap verifikimin
                  </a>
                )}
                <Link className="btn btn-ghost" to="/rrjeti">
                  Rrjeti blockchain
                </Link>
              </div>
              {d.verifyUrl && (
                <p className="muted small">
                  Lidhja e verifikimit (/v/{d.copyId}) mban çelësin e kopjes pas shenjës #. Kjo pjesë nuk i dërgohet kurrë serverit.
                </p>
              )}
              <dl className="kv small">
                <dt>Gjurma (SHA-256)</dt>
                <dd className="mono break">{d.receipt.digest}</dd>
                <dt>Transaksioni</dt>
                <dd className="mono break">{d.receipt.transactionHash}</dd>
                <dt>Blloku</dt>
                <dd>
                  #{d.receipt.blockNumber} · {formatDateTime(d.receipt.anchoredAt)}
                </dd>
                <dt>Kontrata</dt>
                <dd className="mono break">{d.receipt.registry}</dd>
                {d.credentialId !== null && (
                  <>
                    <dt>ID e kredencialit</dt>
                    <dd>{d.credentialId}</dd>
                  </>
                )}
              </dl>
            </div>
          )}

          <div className="card">
            <h3>Historiku</h3>
            {d.history.length === 0 ? (
              <p className="muted small">Regjistri i auditimit do të shfaqet këtu sapo moduli i auditimit të jetë në main.</p>
            ) : (
              <ul className="timeline">
                {d.history.map((h, i) => {
                  const note = historyNote(h);
                  return (
                    <li key={i}>
                      <div>
                        <strong>{AUDIT_ACTIONS[h.action] ?? h.action}</strong>
                        {note && <span className="muted"> · {note}</span>}
                      </div>
                      <div className="when">
                        {formatDateTime(h.at)} · {h.actor}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div>
          <div className="card">
            <h3>Rrjedha e miratimit</h3>
            <ol className="steps">
              {STEPS.map((s, i) => (
                <li key={s.status} className={i < current || (d.status === "issued" && i === current) ? "done" : i === current ? "current" : ""}>
                  {s.label}
                </li>
              ))}
            </ol>
            {d.status === "rejected" && <div className="alert alert-bad">Refuzuar: {d.rejectionReason}</div>}
            {d.status === "failed" && <div className="alert alert-bad">Lëshimi dështoi: {d.lastError}</div>}
            {d.status === "revoked" && d.revocation && (
              <div className="alert alert-bad">
                Revokuar më {formatDateTime(d.revocation.revokedAt)}: {d.revocationReasons[d.revocation.reason] ?? d.revocation.label ?? d.revocation.reason}
                {" · "}blloku #{d.revocation.blockNumber}
                <div className="mono small break">{d.revocation.transactionHash}</div>
              </div>
            )}

            <div className="actions">
              {can("submit") && (
                <button className="btn btn-primary" disabled={!!busy} onClick={() => void act("submit")}>
                  Dërgo te dekani
                </button>
              )}
              {can("approve") && (
                <button className="btn btn-primary" disabled={!!busy} onClick={() => void act("approve")}>
                  {isRector ? "Mirato dhe lësho diplomën" : "Mirato"}
                </button>
              )}
              {can("retry") && (
                <button className="btn btn-primary" disabled={!!busy} onClick={() => void act("retry")}>
                  Provo sërish lëshimin
                </button>
              )}
              {can("reject") && (
                <button className="btn btn-ghost" disabled={!!busy} onClick={() => setDialog("reject")}>
                  Refuzo…
                </button>
              )}
              {can("revoke") && (
                <button
                  className="btn btn-danger"
                  disabled={!!busy}
                  onClick={() => {
                    setRevokeReason(reasons[0]?.[0] ?? "");
                    setDialog("revoke");
                  }}
                >
                  Revoko…
                </button>
              )}
            </div>
            {d.actions.length === 0 && !["issued", "revoked", "rejected"].includes(d.status) && (
              <p className="muted small">Ky hap i takon një roli tjetër ose një përdoruesi tjetër.</p>
            )}
          </div>
        </div>
      </div>

      {dialog && (
        <div className="dialog-backdrop" onClick={() => !busy && setDialog(null)}>
          <div className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            {dialog === "reject" ? (
              <>
                <h3>Refuzo rastin</h3>
                <label className="field">
                  Arsyeja e refuzimit
                  <textarea rows={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
                </label>
                <div className="actions">
                  <button className="btn btn-danger" disabled={!rejectReason.trim() || !!busy} onClick={() => void act("reject", { reason: rejectReason })}>
                    Refuzo
                  </button>
                  <button className="btn btn-ghost" disabled={!!busy} onClick={() => setDialog(null)}>
                    Anulo
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3>Revoko diplomën</h3>
                <p className="small">Revokimi regjistrohet në blockchain dhe nuk mund të zhbëhet. Arsyeja ruhet si tekst në zinxhir.</p>
                <label className="field">
                  Arsyeja
                  <select value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)}>
                    {reasons.map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="actions">
                  <button className="btn btn-danger" disabled={!revokeReason || !!busy} onClick={() => void act("revoke", { reason: revokeReason })}>
                    {busy === "revoke" ? "Po revokohet…" : "Revoko në blockchain"}
                  </button>
                  <button className="btn btn-ghost" disabled={!!busy} onClick={() => setDialog(null)}>
                    Anulo
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
