import { useEffect, useState } from "react";
import { api } from "../api";
import "./pages.css";

interface SealKey {
  keyId: string;
  verificationMethod: string;
  publicKeyMultibase: string;
  addedAt: number;
  revokedAt: number;
}

interface NetworkStatus {
  chainId: number;
  consensus: string;
  client: string;
  blockNumber: number;
  blockTime: string | null;
  validators: string[];
  peers: number | null;
  deployed: boolean;
  contracts: { institutionRegistry: string | null; credentialRegistry: string | null; verificationLog: string | null };
  accounts: { governor: string; issuer: string; verifier: string };
  institution: { id: number; name: string; did: string; admin: string; status: number; registeredAt: number } | null;
  sealKeys: SealKey[];
  totals: { issued: number; revoked: number };
}

const REFRESH_MS = 5000;

/** InstitutionStatus in InstitutionRegistry: None 0, Pending 1, Approved 2, Suspended 3, Closed 4. */
const INSTITUTION_STATUS: Record<number, { label: string; tone: string }> = {
  0: { label: "Nuk ekziston", tone: "neutral" },
  1: { label: "Në pritje", tone: "warn" },
  2: { label: "Aprovuar", tone: "ok" },
  3: { label: "Pezulluar", tone: "bad" },
  4: { label: "Mbyllur", tone: "bad" },
};

const fmtTime = (unixSeconds: number) => (unixSeconds ? new Date(unixSeconds * 1000).toLocaleString("sq-AL") : "–");

export function Network() {
  const [status, setStatus] = useState<NetworkStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const tick = () =>
      api<NetworkStatus>("/api/public/network")
        .then((s) => {
          if (!alive) return;
          setStatus(s);
          setError(null);
        })
        .catch((e: Error) => alive && setError(e.message));
    void tick();
    const timer = setInterval(tick, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  if (!status) {
    return error ? (
      <div className="alert alert-bad">Rrjeti nuk përgjigjet: {error}</div>
    ) : (
      <div className="card muted">Po lexohet rrjeti…</div>
    );
  }

  const faulty = Math.max(0, Math.floor((status.validators.length - 1) / 3));
  const inst = status.institution;
  const instStatus = inst ? INSTITUTION_STATUS[inst.status] ?? INSTITUTION_STATUS[0] : null;

  return (
    <>
      <section className="section">
        <h1>Rrjeti blockchain</h1>
        <p className="muted">
          Rrjet privat me leje: {status.client}, konsensus {status.consensus}, chain id {status.chainId}. Leximi është publik, shkrimi
          vetëm nga llogaritë e lejuara.
        </p>
      </section>
      {error && <div className="alert alert-warn">Përditësimi i fundit dështoi: {error}</div>}
      {!status.deployed && (
        <div className="alert alert-warn">
          Kontratat nuk janë vendosur ende. Ekzekuto <code>npm run contracts:deploy</code>.
        </div>
      )}

      <div className="grid grid-4 section">
        <div className="card">
          <div className="stat">
            <span className="pulse" />#{status.blockNumber}
          </div>
          <div className="stat-label">Blloku i fundit</div>
          <div className="muted small">{status.blockTime && new Date(status.blockTime).toLocaleString("sq-AL")}</div>
        </div>
        <div className="card">
          <div className="stat">{status.validators.length}</div>
          <div className="stat-label">Validatorë (QBFT)</div>
          <div className="muted small">toleron {faulty} nyje me defekt</div>
        </div>
        <div className="card">
          <div className="stat">{status.totals.issued}</div>
          <div className="stat-label">Diploma të lëshuara</div>
        </div>
        <div className="card">
          <div className="stat">{status.totals.revoked}</div>
          <div className="stat-label">Të revokuara</div>
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h3>Validatorët</h3>
          <ol className="mono" style={{ paddingLeft: 20, margin: 0 }}>
            {status.validators.map((v) => (
              <li key={v} style={{ padding: "4px 0" }}>
                {v}
              </li>
            ))}
          </ol>
          {status.validators.length === 0 && <p className="muted small">Nyja nuk i ktheu validatorët.</p>}
          <p className="muted small" style={{ marginTop: 10, marginBottom: 0 }}>
            Nyja e pyetur ka {status.peers ?? "?"} lidhje me nyjet e tjera.
          </p>
        </div>

        <div className="card">
          <h3>Kontratat</h3>
          <dl className="kv small">
            <dt>InstitutionRegistry</dt>
            <dd className="mono">{status.contracts.institutionRegistry ?? "–"}</dd>
            <dt>CredentialRegistry</dt>
            <dd className="mono">{status.contracts.credentialRegistry ?? "–"}</dd>
            <dt>VerificationLog</dt>
            <dd className="mono">{status.contracts.verificationLog ?? "–"}</dd>
          </dl>
        </div>

        <div className="card">
          <h3>Institucioni</h3>
          {inst ? (
            <dl className="kv small">
              <dt>ID</dt>
              <dd>{inst.id}</dd>
              <dt>Emri</dt>
              <dd>{inst.name}</dd>
              <dt>DID</dt>
              <dd className="mono">{inst.did || "–"}</dd>
              <dt>Statusi</dt>
              <dd>
                <span className={`badge tone-${instStatus!.tone}`}>{instStatus!.label}</span>
              </dd>
              <dt>Regjistruar më</dt>
              <dd>{fmtTime(inst.registeredAt)}</dd>
              <dt>Llogaria lëshuese</dt>
              <dd className="mono">{status.accounts.issuer}</dd>
            </dl>
          ) : (
            <p className="muted small">Llogaria lëshuese nuk i përket ende asnjë institucioni.</p>
          )}
        </div>

        <div className="card">
          <h3>Çelësat e vulës</h3>
          {status.sealKeys.length === 0 ? (
            <p className="muted small">Asnjë çelës i regjistruar.</p>
          ) : (
            <ul className="list small">
              {status.sealKeys.map((k) => (
                <li key={k.keyId}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <strong>{k.keyId}</strong>
                    {k.revokedAt ? (
                      <span className="badge tone-bad">Tërhequr</span>
                    ) : (
                      <span className="badge tone-ok">I vlefshëm</span>
                    )}
                  </div>
                  <div className="mono muted">{k.publicKeyMultibase}</div>
                  <div className="muted">
                    Shtuar: {fmtTime(k.addedAt)}
                    {k.revokedAt ? ` · Tërhequr: ${fmtTime(k.revokedAt)}` : ""}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="muted small" style={{ marginTop: 10, marginBottom: 0 }}>
            ECDSA P-256 (ecdsa-jcs-2019). Verifikuesi e merr çelësin nga zinxhiri, jo nga serveri.
          </p>
        </div>
      </div>
    </>
  );
}
