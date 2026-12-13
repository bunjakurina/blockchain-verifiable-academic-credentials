import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { REVOCATION_REASONS, type AnchorReceipt } from "@kadis/shared";
import { api } from "../api";
import { useAuth } from "../auth";
import { StatusBadge } from "../components/StatusBadge";
import { AUDIT_ACTIONS, fmtDate, fmtDateTime, shortHex } from "../labels";

interface Detail {
  id: string;
  diplomaNumber: string;
  semsRef: string;
  status: string;
  student: { studentId: string; givenName: string; familyName: string; birthDate: string; birthPlace: string };
  ects: number;
  averageGrade: number;
  thesisTitle: string | null;
  completionDate: string;
  programme: {
    code: string;
    name: string;
    level: string;
    eqfLevel: number;
    faculty: string;
    degreeTitle: string;
    requiredEcts: number;
    accreditation: { decision: string; from: string; until: string };
  } | null;
  digest: string | null;
  receipt: AnchorReceipt | null;
  revocation: { reason: string; replacedByNumber: string | null; transactionHash: string; blockNumber: number; revokedAt: string; by: string } | null;
  rejectionReason: string | null;
  lastError: string | null;
  verifyUrl: string | null;
  qrDataUrl: string | null;
  pdfAvailable: boolean;
  createdAt: string;
  issuedAt: string | null;
  actions: string[];
  history: { at: string; actor: string; action: string; details: Record<string, unknown> }[];
}

const FLOW = [
  { key: "received", label: "Pranuar nga SEMS (lidhësi kontrolloi ECTS, notën, akreditimin)" },
  { key: "submitted", label: "Kontrolluar nga referenti dhe dërguar te dekani" },
  { key: "dean_approved", label: "Miratuar nga dekani" },
  { key: "issuing", label: "Miratuar nga rektori, vulosur dhe ankoruar në blockchain" },
  { key: "issued", label: "Lëshuar: PDF me kod QR dhe kopje verifikimi" },
];
// Index of the last step this status has completed; the step after it is the one waiting.
const REACHED: Record<string, number> = { received: 0, submitted: 1, dean_approved: 2, issuing: 2, failed: 2, rejected: 0, issued: 4, revoked: 4 };

function Stepper({ status }: { status: string }) {
  const reached = REACHED[status] ?? 0;
  const next = reached + 1;
  const nextClass = status === "failed" ? "failed" : status === "rejected" ? "" : "current";
  return (
    <ol className="stepper">
      {FLOW.map((s, i) => (
        <li key={s.key} className={i <= reached ? "done" : i === next ? nextClass : ""}>
          {s.label}
        </li>
      ))}
    </ol>
  );
}

function historyDetail(h: Detail["history"][number]): string {
  const d = h.details;
  if (h.action === "diploma.anchored") return `blloku #${d.blockNumber}, tx ${shortHex(String(d.transactionHash))}`;
  if (h.action === "diploma.sealed") return `gjurma ${shortHex(String(d.digest))}`;
  if (h.action === "diploma.rejected") return String(d.reason ?? "");
  if (h.action === "diploma.revoked") return `${REVOCATION_REASONS[String(d.reason)] ?? d.reason}, blloku #${d.blockNumber}`;
  if (h.action === "diploma.issue_failed") return String(d.error ?? "");
  return "";
}

export function DiplomaDetail() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [panel, setPanel] = useState<"reject" | "revoke" | null>(null);
  const [reason, setReason] = useState("");
  const [revokeReason, setRevokeReason] = useState("data-error");
  const [replacedBy, setReplacedBy] = useState("");

  const load = useCallback(async () => {
    try {
      setD(await api<Detail>(`/api/diplomas/${id}`));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(action: string, body: Record<string, unknown> = {}) {
    setBusy(action);
    setError(null);
    try {
      setD(await api<Detail>(`/api/diplomas/${id}/${action}`, { body }));
      setPanel(null);
      setReason("");
    } catch (e) {
      setError((e as Error).message);
      await load();
    } finally {
      setBusy(null);
    }
  }

  if (!d) return error ? <div className="alert alert-bad">{error}</div> : <p className="muted">Duke u ngarkuar…</p>;
  const can = (a: string) => d.actions.includes(a);
  const p = d.programme;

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
      {busy === "approve" && user?.role === "rector" && (
        <div className="alert alert-info progress-item current">
          <span className="spinner" /> Duke ndërtuar kredencialin, duke e vulosur, duke e ankoruar në blockchain dhe duke krijuar PDF-në…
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
                {fmtDate(d.student.birthDate)}, {d.student.birthPlace}
              </dd>
              <dt>Fakulteti</dt>
              <dd>{p?.faculty}</dd>
              <dt>Programi</dt>
              <dd>
                {p?.name} · {p?.level} (EQF {p?.eqfLevel})
              </dd>
              <dt>Titulli</dt>
              <dd>{p?.degreeTitle}</dd>
              <dt>ECTS</dt>
              <dd>
                {d.ects} (kërkohen {p?.requiredEcts})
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
              <dd>{fmtDate(d.completionDate)}</dd>
              <dt>Akreditimi (AKA)</dt>
              <dd>
                {p?.accreditation.decision}, {fmtDate(p?.accreditation.from ?? "")} deri {fmtDate(p?.accreditation.until ?? "")}
              </dd>
            </dl>
          </div>

          {(d.status === "issued" || d.status === "revoked") && d.receipt && (
            <div className="card">
              <h3>Diploma e lëshuar</h3>
              <div className="qr-box">
                {d.qrDataUrl && <img src={d.qrDataUrl} alt="Kodi QR i verifikimit" />}
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div className="actions" style={{ marginBottom: 12 }}>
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
                  </div>
                  <p className="muted small" style={{ margin: 0 }}>
                    Kodi QR përmban lidhjen me çelësin e kopjes pas shenjës #. Kjo pjesë nuk i dërgohet kurrë serverit.
                  </p>
                </div>
              </div>
              <dl className="kv small" style={{ marginTop: 16 }}>
                <dt>Gjurma (SHA-256)</dt>
                <dd className="mono">{d.receipt.digest}</dd>
                <dt>Transaksioni</dt>
                <dd className="mono">{d.receipt.transactionHash}</dd>
                <dt>Blloku</dt>
                <dd>
                  #{d.receipt.blockNumber} · {fmtDateTime(d.receipt.anchoredAt)}
                </dd>
                <dt>Kontrata</dt>
                <dd className="mono">{d.receipt.registry}</dd>
              </dl>
            </div>
          )}

          <div className="card">
            <h3>Historiku (regjistri i auditimit)</h3>
            <ul className="timeline">
              {d.history.map((h, i) => (
                <li key={i}>
                  <div>
                    <strong>{AUDIT_ACTIONS[h.action] ?? h.action}</strong> {historyDetail(h) && <span className="muted">· {historyDetail(h)}</span>}
                  </div>
                  <div className="when">
                    {fmtDateTime(h.at)} · {h.actor}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div>
          <div className="card">
            <h3>Rrjedha e miratimit</h3>
            <Stepper status={d.status} />
            {d.status === "rejected" && <div className="alert alert-bad">Refuzuar: {d.rejectionReason}</div>}
            {d.status === "failed" && <div className="alert alert-bad">Lëshimi dështoi: {d.lastError}</div>}
            {d.status === "revoked" && d.revocation && (
              <div className="alert alert-bad">
                Revokuar më {fmtDateTime(d.revocation.revokedAt)}: {REVOCATION_REASONS[d.revocation.reason] ?? d.revocation.reason}
                {d.revocation.replacedByNumber && <> · zëvendësuar me {d.revocation.replacedByNumber}</>} · blloku #{d.revocation.blockNumber}
              </div>
            )}

            <div className="actions">
              {can("submit") && (
                <button className="btn btn-primary" disabled={!!busy} onClick={() => act("submit")}>
                  Dërgo te dekani
                </button>
              )}
              {can("approve") && (
                <button className={`btn ${user?.role === "rector" ? "btn-gold" : "btn-primary"}`} disabled={!!busy} onClick={() => act("approve")}>
                  {user?.role === "rector" ? "Mirato dhe lësho diplomën" : "Mirato"}
                </button>
              )}
              {can("retry") && (
                <button className="btn btn-primary" disabled={!!busy} onClick={() => act("retry")}>
                  Provo sërish lëshimin
                </button>
              )}
              {can("reject") && (
                <button className="btn btn-ghost" disabled={!!busy} onClick={() => setPanel(panel === "reject" ? null : "reject")}>
                  Refuzo…
                </button>
              )}
              {can("revoke") && (
                <button className="btn btn-danger" disabled={!!busy} onClick={() => setPanel(panel === "revoke" ? null : "revoke")}>
                  Revoko…
                </button>
              )}
            </div>
            {!d.actions.length && !["issued", "revoked", "rejected"].includes(d.status) && (
              <p className="muted small" style={{ marginTop: 12 }}>
                Ky hap i takon një roli tjetër.
              </p>
            )}

            {panel === "reject" && (
              <div style={{ marginTop: 16 }}>
                <label className="field">
                  Arsyeja e refuzimit
                  <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
                </label>
                <button className="btn btn-danger" disabled={!reason.trim() || !!busy} onClick={() => act("reject", { reason })}>
                  Refuzo rastin
                </button>
              </div>
            )}

            {panel === "revoke" && (
              <div style={{ marginTop: 16 }}>
                <label className="field">
                  Arsyeja (ruhet në blockchain)
                  <select value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)}>
                    {Object.entries(REVOCATION_REASONS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Zëvendësohet me diplomën nr. (opsionale)
                  <input value={replacedBy} onChange={(e) => setReplacedBy(e.target.value)} placeholder="FIEK-2026-000123" />
                </label>
                <button
                  className="btn btn-danger"
                  disabled={!!busy}
                  onClick={() => {
                    if (window.confirm("Revokimi regjistrohet në blockchain dhe nuk mund të zhbëhet. Vazhdoni?")) {
                      void act("revoke", { reason: revokeReason, replacedBy: replacedBy || undefined });
                    }
                  }}
                >
                  Revoko në blockchain
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
