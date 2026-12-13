import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { api, getPublicConfig } from "../api";
import { useAuth } from "../auth";
import { StatusBadge } from "../components/StatusBadge";
import { ROLE, ROLE_QUEUE, STATUS_FILTERS, fmtDate, fmtDateTime } from "../labels";

interface Row {
  id: string;
  diplomaNumber: string;
  name: string;
  programme: string;
  level: string;
  completionDate: string;
  status: string;
  updatedAt: string;
}

interface SeedResult {
  semsRef: string;
  name: string;
  status: "created" | "duplicate" | "rejected";
  diplomaNumber?: string;
  errors?: string[];
}

export function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [filter, setFilter] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [all, setAll] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [seedResults, setSeedResults] = useState<SeedResult[] | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await api<{ diplomas: Row[] }>("/api/diplomas");
      setAll(r.diplomas);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    getPublicConfig().then((c) => setDemoMode(c.demoMode), () => undefined);
  }, [load]);

  useEffect(() => {
    setRows(filter ? all.filter((r) => r.status === filter) : all);
  }, [all, filter]);

  async function seed(mode: "standard" | "random") {
    setSeeding(true);
    setSeedResults(null);
    try {
      const r = await api<{ results: SeedResult[] }>("/api/demo/sems-seed", { body: { mode } });
      setSeedResults(r.results);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSeeding(false);
    }
  }

  const queue = user ? ROLE_QUEUE[user.role] : undefined;
  const waiting = queue ? all.filter((r) => r.status === queue.status).length : 0;
  const count = (status: string) => all.filter((r) => r.status === status).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Diplomat</h1>
          <p className="muted">
            {user?.fullName} · {user && ROLE[user.role]}
          </p>
        </div>
        {demoMode && (
          <div className="actions">
            <button className="btn btn-ghost" disabled={seeding} onClick={() => seed("standard")}>
              Ngarko rastet demo nga SEMS
            </button>
            <button className="btn btn-ghost" disabled={seeding} onClick={() => seed("random")}>
              + Student i ri demo
            </button>
          </div>
        )}
      </div>

      {queue && waiting > 0 && (
        <div className="alert alert-info">
          Keni <strong>{waiting}</strong> {waiting === 1 ? queue.one : queue.many}.{" "}
          <button className="btn btn-sm btn-ghost" onClick={() => setFilter(queue.status)}>
            {waiting === 1 ? "Shfaqe" : "Shfaqi"}
          </button>
        </div>
      )}
      {error && <div className="alert alert-bad">{error}</div>}
      {seedResults && (
        <div className="card">
          <h3>Përgjigja e lidhësit SEMS</h3>
          <ul className="timeline">
            {seedResults.map((r) => (
              <li key={r.semsRef}>
                <strong>{r.name}</strong> <span className="muted small">({r.semsRef})</span>:{" "}
                {r.status === "created" && <span className="badge tone-ok">pranuar si {r.diplomaNumber}</span>}
                {r.status === "duplicate" && <span className="badge tone-neutral">ekziston ({r.diplomaNumber})</span>}
                {r.status === "rejected" && (
                  <>
                    <span className="badge tone-bad">refuzuar</span> <span className="small">{r.errors?.join("; ")}</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-4">
        <div className="card">
          <div className="stat">{all.length}</div>
          <div className="stat-label">Raste gjithsej</div>
        </div>
        <div className="card">
          <div className="stat">{count("received") + count("submitted") + count("dean_approved")}</div>
          <div className="stat-label">Në miratim</div>
        </div>
        <div className="card">
          <div className="stat">{count("issued")}</div>
          <div className="stat-label">Të lëshuara</div>
        </div>
        <div className="card">
          <div className="stat">{count("revoked")}</div>
          <div className="stat-label">Të revokuara</div>
        </div>
      </div>

      <div className="card">
        <div className="tabs">
          {STATUS_FILTERS.map((f) => (
            <button key={f.value} className={`tab ${filter === f.value ? "active" : ""}`} onClick={() => setFilter(f.value)}>
              {f.label}
              {f.value && ` (${count(f.value)})`}
            </button>
          ))}
        </div>
        {loading ? (
          <p className="muted">Duke u ngarkuar…</p>
        ) : rows.length === 0 ? (
          <p className="muted">
            Nuk ka raste{filter ? " me këtë status" : ""}.{" "}
            {!all.length && demoMode && "Klikoni “Ngarko rastet demo nga SEMS” për të filluar."}
          </p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Nr. i diplomës</th>
                  <th>Studenti</th>
                  <th>Programi</th>
                  <th>Diplomuar</th>
                  <th>Statusi</th>
                  <th>Ndryshuar</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="clickable" onClick={() => navigate(`/staf/diploma/${r.id}`)}>
                    <td className="mono nowrap">{r.diplomaNumber}</td>
                    <td>
                      <strong>{r.name}</strong>
                    </td>
                    <td>
                      {r.programme} <span className="muted small">({r.level})</span>
                    </td>
                    <td>{fmtDate(r.completionDate)}</td>
                    <td>
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="muted small">{fmtDateTime(r.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
