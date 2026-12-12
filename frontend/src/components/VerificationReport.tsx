import type { CheckState, VerificationResult } from "@academic/shared";
import { fmtDate, fmtDateTime } from "../labels";

const ICON: Record<CheckState, string> = { ok: "✓", fail: "✕", warn: "!", skip: "–" };

export function VerificationReport({ result }: { result: VerificationResult }) {
  const vc = result.credential;
  const s = vc?.credentialSubject;
  const a = s?.achievement;
  const verdict =
    result.verdict === "valid"
      ? {
          cls: "ok",
          icon: "✓",
          title: "Diplomë e vlefshme",
          text: `E lëshuar nga ${result.institution?.name ?? vc?.issuer.name}, e vulosur elektronikisht dhe e regjistruar në blockchain-in KADIS. Të dhënat më poshtë janë origjinale.`,
        }
      : result.verdict === "revoked"
        ? {
            cls: "bad",
            icon: "!",
            title: "Diplomë e revokuar",
            text: `Diploma është lëshuar nga ${result.institution?.name ?? "institucioni"}, por është revokuar më ${result.revokedAt ? fmtDateTime(result.revokedAt) : "?"} (${result.revocationReason}). Nuk duhet të pranohet.`,
          }
        : {
            cls: "bad",
            icon: "✕",
            title: "Diplomë e pavlefshme",
            text: "Të paktën një kontroll dështoi. Dokumenti është ndryshuar ose nuk është lëshuar përmes KADIS. Mos e pranoni.",
          };

  return (
    <div>
      <div className={`verdict verdict-${verdict.cls}`}>
        <div className="verdict-icon">{verdict.icon}</div>
        <div>
          <h2>{verdict.title}</h2>
          <p>{verdict.text}</p>
        </div>
      </div>

      {s && a && (
        <div className={`diploma-card ${result.verdict === "valid" ? "" : "unverified"}`}>
          {result.verdict === "invalid" && <p className="alert alert-warn small">Këto janë të dhënat që shkruan dokumenti; ato NUK janë konfirmuar.</p>}
          <div className="issuer">{vc!.issuer.name}</div>
          <div className="muted small">{a.faculty}</div>
          <div className="name">
            {s.givenName} {s.familyName}
          </div>
          <div className="muted small">
            Lindur më {fmtDate(s.birthDate)}, {s.birthPlace} · ID e studentit {s.studentId}
          </div>
          <div className="title">{a.title}</div>
          <dl className="kv">
            <dt>Niveli</dt>
            <dd>
              {a.level} (EQF {a.eqfLevel})
            </dd>
            <dt>Programi</dt>
            <dd>{a.programme}</dd>
            <dt>ECTS</dt>
            <dd>{a.ects}</dd>
            <dt>Nota mesatare</dt>
            <dd>{a.averageGrade.toFixed(2).replace(".", ",")} (shkalla 6–10)</dd>
            {a.thesisTitle && (
              <>
                <dt>Tema e diplomës</dt>
                <dd>{a.thesisTitle}</dd>
              </>
            )}
            <dt>Data e diplomimit</dt>
            <dd>{fmtDate(a.completionDate)}</dd>
            <dt>Nr. i diplomës</dt>
            <dd>{a.diplomaNumber}</dd>
            <dt>Akreditimi</dt>
            <dd>
              {a.accreditation.agency}, vendimi {a.accreditation.decision}, deri më {fmtDate(a.accreditation.validUntil)}
            </dd>
          </dl>
        </div>
      )}

      <section className="card">
        <h3>Kontrollet e kryera në shfletuesin tuaj</h3>
        <ul className="checks">
          {result.checks.map((c) => (
            <li key={c.id} className={`check check-${c.state}`}>
              <span className="check-icon">{ICON[c.state]}</span>
              <div>
                <strong>{c.label}</strong>
                <span className="detail">{c.detail}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <details className="card">
        <summary>Detaje teknike</summary>
        <dl className="kv small">
          <dt>Gjurma (SHA-256)</dt>
          <dd className="mono">{result.digest ?? "–"}</dd>
          <dt>Rrjeti</dt>
          <dd>KADIS · Hyperledger Besu (QBFT), chainId {result.chain.chainId}</dd>
          <dt>DiplomaRegistry</dt>
          <dd className="mono">{result.chain.diplomaRegistry}</dd>
          <dt>InstitutionRegistry</dt>
          <dd className="mono">{result.chain.institutionRegistry}</dd>
          {result.record && (
            <>
              <dt>Llogaria lëshuese</dt>
              <dd className="mono">{result.record.issuer}</dd>
              <dt>Ankoruar më</dt>
              <dd>{result.anchoredAt ? fmtDateTime(result.anchoredAt) : "–"}</dd>
            </>
          )}
          {vc?.proof && (
            <>
              <dt>Metoda e vulës</dt>
              <dd className="mono">{vc.proof.verificationMethod}</dd>
              <dt>Vulosur më</dt>
              <dd>{fmtDateTime(vc.proof.created)}</dd>
            </>
          )}
        </dl>
      </details>
    </div>
  );
}
