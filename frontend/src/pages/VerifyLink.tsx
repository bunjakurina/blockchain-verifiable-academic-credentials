import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import { openCopy, type CopyEnvelope, type VerificationResult } from "@academic/shared";
import { api } from "../api";
import { VerificationReport } from "../components/VerificationReport";
import { runVerification } from "../verifier";

const STEPS = ["Shkarkimi i kopjes së enkriptuar", "Dekriptimi në shfletues (AES-GCM)", "Leximi i regjistrit në blockchain dhe kontrolli i vulës"];

/** Opened from the QR code: /v/<copyId>#k=<key>. */
export function VerifyLink() {
  const { copyId = "" } = useParams();
  const location = useLocation();
  const [step, setStep] = useState(0);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setError(null);
    setStep(0);
    (async () => {
      const key = new URLSearchParams(location.hash.slice(1)).get("k");
      if (!key) throw new Error("Lidhja nuk përmban çelësin e kopjes (pjesa pas #k=). Skanoni sërish kodin QR nga diploma.");
      const envelope = await api<CopyEnvelope>(`/api/public/copies/${encodeURIComponent(copyId)}`);
      if (cancelled) return;
      setStep(1);
      const payload = await openCopy<{ vc: unknown; receipt?: unknown }>(copyId.toLowerCase(), envelope, key);
      if (cancelled) return;
      setStep(2);
      const verification = await runVerification(payload);
      if (!cancelled) setResult(verification);
    })().catch((e: Error) => {
      if (!cancelled) setError(e.message);
    });
    return () => {
      cancelled = true;
    };
  }, [copyId, location.hash]);

  return (
    <div style={{ maxWidth: 860, margin: "0 auto" }}>
      <div className="page-head">
        <div>
          <h1>Verifikimi i diplomës</h1>
          <p className="muted">Gjithçka llogaritet këtu, në shfletuesin tuaj. Serveri sheh vetëm një kopje të enkriptuar.</p>
        </div>
      </div>
      {error ? (
        <>
          <div className="alert alert-bad">
            <strong>Verifikimi nuk u krye.</strong> {error}
          </div>
          <Link to="/verifiko" className="btn btn-ghost">
            Provo me PDF-në e diplomës
          </Link>
        </>
      ) : result ? (
        <VerificationReport result={result} />
      ) : (
        <div className="card">
          <div className="progress">
            {STEPS.map((label, i) => (
              <div key={label} className={`progress-item ${i < step ? "done" : i === step ? "current" : ""}`}>
                {i < step ? <span>✓</span> : i === step ? <span className="spinner" /> : <span>○</span>}
                {label}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
