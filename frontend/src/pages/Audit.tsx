import { useEffect, useState } from "react";
import { api } from "../api";
import { AUDIT_ACTIONS, fmtDateTime } from "../labels";

interface AuditResponse {
  entries: { id: string; at: string; actor: string; action: string; entity_id: string | null; details: Record<string, unknown>; prev_hash: string; hash: string }[];
  integrity: { ok: boolean; count: number; head: string; brokenAt?: string };
}

export function Audit() {
  const [data, setData] = useState<AuditResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<AuditResponse>("/api/audit").then(setData, (e: Error) => setError(e.message));
  }, []);

  if (error) return <div className="alert alert-bad">{error}</div>;
  if (!data) return <p className="muted">Duke u ngarkuar…</p>;
  const { integrity } = data;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Regjistri i auditimit</h1>
          <p className="muted">Çdo hyrje përmban gjurmën e hyrjes së mëparshme. Ndryshimi ose fshirja e një hyrjeje i prish të gjitha gjurmët pas saj.</p>
        </div>
      </div>
      <div className={`alert ${integrity.ok ? "alert-ok" : "alert-bad"}`}>
        {integrity.ok ? (
          <>
            Zinxhiri është i paprekur: {integrity.count} hyrje, gjurma e fundit <code>{integrity.head.slice(0, 24)}…</code>
          </>
        ) : (
          <>Zinxhiri është prishur te hyrja #{integrity.brokenAt}.</>
        )}
      </div>
      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>#</th>
              <th>Koha</th>
              <th>Veprimi</th>
              <th>Kush</th>
              <th>Gjurma</th>
            </tr>
          </thead>
          <tbody>
            {data.entries.map((e) => (
              <tr key={e.id}>
                <td className="muted">{e.id}</td>
                <td className="small">{fmtDateTime(e.at)}</td>
                <td>
                  {AUDIT_ACTIONS[e.action] ?? e.action}
                  {e.entity_id && <div className="muted small mono">{e.entity_id}</div>}
                </td>
                <td className="small">{e.actor}</td>
                <td className="mono small" title={e.hash}>
                  {e.hash.slice(0, 12)}…
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
