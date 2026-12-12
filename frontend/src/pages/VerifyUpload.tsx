import { useRef, useState, type DragEvent } from "react";
import { useNavigate } from "react-router";
import { parseVerificationLink, readDiplomaPdf, type VerificationResult } from "@academic/shared";
import { VerificationReport } from "../components/VerificationReport";
import { runVerification } from "../verifier";

/** Verification without the QR code: a diploma PDF, a VC JSON file, or a pasted link. */
export function VerifyUpload() {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File) {
    setBusy(true);
    setError(null);
    setResult(null);
    setFileName(file.name);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let payload: { vc: unknown; receipt?: unknown };
      if (file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf") {
        payload = await readDiplomaPdf(bytes);
      } else {
        const json = JSON.parse(new TextDecoder().decode(bytes));
        payload = json && typeof json === "object" && "vc" in json ? json : { vc: json };
      }
      setResult(await runVerification(payload));
    } catch (e) {
      setError(e instanceof SyntaxError ? "Skedari nuk është JSON i vlefshëm." : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (file) void handleFile(file);
  }

  function openLink() {
    const parsed = parseVerificationLink(link);
    if (!parsed) {
      setError("Lidhja duhet të jetë e formës …/v/<id>#k=<çelësi>, siç e jep kodi QR.");
      return;
    }
    navigate(`/v/${parsed.copyId}#k=${parsed.key}`);
  }

  return (
    <div style={{ maxWidth: 860, margin: "0 auto" }}>
      <div className="page-head">
        <div>
          <h1>Verifiko një diplomë</h1>
          <p className="muted">Skanoni kodin QR me kamerën e telefonit, ose përdorni njërën nga mënyrat më poshtë.</p>
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h3>PDF-ja ose skedari i kredencialit</h3>
          <div
            className={`dropzone ${over ? "over" : ""}`}
            onClick={() => input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={onDrop}
          >
            <input
              ref={input}
              type="file"
              accept=".pdf,.json,application/pdf,application/json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
                e.target.value = "";
              }}
            />
            <strong>Tërhiqeni PDF-në e diplomës këtu</strong>
            <p className="muted small" style={{ margin: "6px 0 0" }}>
              ose klikoni për ta zgjedhur. Pranohet edhe diploma-vc.json. Skedari nuk ngarkohet askund.
            </p>
          </div>
        </div>
        <div className="card">
          <h3>Lidhja nga kodi QR</h3>
          <label className="field">
            Lidhja e verifikimit
            <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="http://…/v/…#k=…" />
          </label>
          <button className="btn btn-primary" onClick={openLink} disabled={!link.trim()}>
            Verifiko lidhjen
          </button>
        </div>
      </div>

      {busy && (
        <div className="card progress-item current">
          <span className="spinner" /> Duke verifikuar {fileName}…
        </div>
      )}
      {error && <div className="alert alert-bad">{error}</div>}
      {result && <VerificationReport result={result} />}
    </div>
  );
}
