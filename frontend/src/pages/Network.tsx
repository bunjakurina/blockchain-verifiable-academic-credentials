import { useEffect, useState } from "react";
import { p256ToMultikey } from "@kadis/shared";
import { getBytes } from "ethers";
import { api } from "../api";
import { fmtDateTime } from "../labels";

interface NetworkStatus {
  chainId: number;
  consensus: string;
  client: string;
  blockNumber: number;
  blockTime: string | null;
  validators: string[];
  peers: number | null;
  contracts: { diplomaRegistry: string; institutionRegistry: string; deployedAtBlock: number };
  totals: { issued: number; revoked: number };
  institution: { id: number; did: string; name: string; active: boolean; registeredAt: number };
  issuerAccount: string;
  sealKey: { id: string; publicKey: string; addedAt: number; revokedAt: number };
}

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
    const timer = setInterval(tick, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  if (!status) return error ? <div className="alert alert-bad">Rrjeti nuk përgjigjet: {error}</div> : <p className="muted">Duke lexuar rrjetin…</p>;
  const key = status.sealKey;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Rrjeti blockchain i KADIS</h1>
          <p className="muted">
            Rrjet privat me leje: {status.client}, konsensus {status.consensus}, chainId {status.chainId}. Lexim publik, shkrim vetëm nga llogaritë e lejuara.
          </p>
        </div>
      </div>
      {error && <div className="alert alert-warn">Përditësimi i fundit dështoi: {error}</div>}

      <div className="grid grid-4">
        <div className="card">
          <div className="stat">
            <span className="pulse" />#{status.blockNumber}
          </div>
          <div className="stat-label">Blloku i fundit</div>
          <div className="muted small">{status.blockTime && fmtDateTime(status.blockTime)}</div>
        </div>
        <div className="card">
          <div className="stat">{status.validators.length}</div>
          <div className="stat-label">Validatorë (QBFT)</div>
          <div className="muted small">toleron {Math.floor((status.validators.length - 1) / 3)} nyje me defekt</div>
        </div>
        <div className="card">
          <div className="stat">{status.totals.issued}</div>
          <div className="stat-label">Diploma të ankoruara</div>
        </div>
        <div className="card">
          <div className="stat">{status.totals.revoked}</div>
          <div className="stat-label">Të revokuara</div>
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h3>Validatorët</h3>
          <p className="muted small">Në prodhim secilin e mban një anëtar tjetër i konsorciumit (UP, MASHTI, AKA, një universitet tjetër).</p>
          <ol className="small mono" style={{ paddingLeft: 20, margin: 0 }}>
            {status.validators.map((v) => (
              <li key={v} style={{ padding: "4px 0" }}>
                {v}
              </li>
            ))}
          </ol>
          <p className="muted small" style={{ marginTop: 10, marginBottom: 0 }}>
            Nyja e pyetur ka {status.peers ?? "?"} lidhje me nyjet e tjera.
          </p>
        </div>
        <div className="card">
          <h3>Kontratat inteligjente</h3>
          <dl className="kv small">
            <dt>DiplomaRegistry</dt>
            <dd className="mono">{status.contracts.diplomaRegistry}</dd>
            <dt>InstitutionRegistry</dt>
            <dd className="mono">{status.contracts.institutionRegistry}</dd>
            <dt>Vendosur në bllokun</dt>
            <dd>#{status.contracts.deployedAtBlock}</dd>
          </dl>
        </div>
        <div className="card">
          <h3>Institucioni në regjistër</h3>
          <dl className="kv small">
            <dt>ID</dt>
            <dd>{status.institution.id}</dd>
            <dt>Emri</dt>
            <dd>{status.institution.name}</dd>
            <dt>DID</dt>
            <dd className="mono">{status.institution.did}</dd>
            <dt>Statusi</dt>
            <dd>{status.institution.active ? <span className="badge tone-ok">Aktiv</span> : <span className="badge tone-bad">Pezulluar</span>}</dd>
            <dt>Llogaria lëshuese</dt>
            <dd className="mono">{status.issuerAccount}</dd>
          </dl>
        </div>
        <div className="card">
          <h3>Çelësi i vulës elektronike</h3>
          <dl className="kv small">
            <dt>Metoda</dt>
            <dd className="mono">
              {status.institution.did}#{key.id}
            </dd>
            <dt>Algoritmi</dt>
            <dd>ECDSA P-256 (ecdsa-jcs-2019)</dd>
            <dt>Multikey</dt>
            <dd className="mono">{key.addedAt ? p256ToMultikey(getBytes(key.publicKey)) : "mungon"}</dd>
            <dt>Regjistruar më</dt>
            <dd>{key.addedAt ? fmtDateTime(key.addedAt * 1000) : "–"}</dd>
            <dt>Statusi</dt>
            <dd>{key.revokedAt ? <span className="badge tone-bad">Tërhequr</span> : <span className="badge tone-ok">I vlefshëm</span>}</dd>
          </dl>
        </div>
      </div>
    </>
  );
}
