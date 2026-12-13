// Staff dashboard: diploma cases grouped by status, with counts. Owner: Rina.
// In demo mode the admin and the referent can load the fictional SEMS cases.
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { RequireUser, useAuth } from "../auth";
import { StatusBadge } from "../components/StatusBadge";
import { CASE_STATUS, type CaseStatus, ROLE } from "../labels";
import "./pages.css";
import "./staff.css";

interface DiplomaSummary {
  id: string;
  diplomaNumber: string;
  name: string;
  studentId: string;
  programme: string;
  level: string | null;
  completionDate: string;
  status: CaseStatus;
  updatedAt: string;
}

interface SeedResult {
  semsRef: string;
  name: string;
  status: "created" | "duplicate" | "rejected";
  diplomaNumber?: string;
  errors?: string[];
}

/** Tab order follows the workflow; "all" comes first. */
const TABS: (CaseStatus | "all")[] = ["all", "received", "submitted", "dean_approved", "issuing", "issued", "failed", "rejected", "revoked"];

/** The status each role is waiting on, for the hint above the table. */
const ROLE_QUEUE: Record<string, CaseStatus | undefined> = {
  referent: "received",
  dean: "submitted",
  rector: "dean_approved",
  admin: "failed",
};

const SEED_STATUS: Record<SeedResult["status"], string> = {
  created: "U pranua",
  duplicate: "Ekzistonte",
  rejected: "U refuzua",
};

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("sq-AL", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function Dashboard() {
  return (
    <RequireUser>
      <DashboardPage />
    </RequireUser>
  );
}

function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [all, setAll] = useState<DiplomaSummary[] | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [tab, setTab] = useState<CaseStatus | "all">("all");
  const [error, setError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [seedResults, setSeedResults] = useState<SeedResult[] | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const r = await api<{ diplomas: DiplomaSummary[]; demoMode: boolean }>("/api/diplomas", { signal });
      setAll(r.diplomas);
      setDemoMode(r.demoMode);
      setError(null);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    void load(ctrl.signal);
    return () => ctrl.abort();
  }, [load]);

  async function seed() {
    setSeeding(true);
    setSeedResults(null);
    try {
      const r = await api<{ results: SeedResult[] }>("/api/demo/sems-seed", { method: "POST" });
      setSeedResults(r.results);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSeeding(false);
    }
  }

  const rows = all ?? [];
  const count = (status: CaseStatus | "all") => (status === "all" ? rows.length : rows.filter((r) => r.status === status).length);
  const shown = tab === "all" ? rows : rows.filter((r) => r.status === tab);
  const queue = user ? ROLE_QUEUE[user.role] : undefined;
  const waiting = queue ? count(queue) : 0;
  const canSeed = demoMode && (user?.role === "admin" || user?.role === "referent");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Diplomat</h1>
          <p className="muted">
            {user?.fullName} · {user && (ROLE[user.role] ?? user.role)}
            {user?.facultyCode && <> · {user.facultyCode}</>}
          </p>
        </div>
        {canSeed && (
          <button className="btn btn-ghost" disabled={seeding} onClick={() => void seed()}>
            {seeding ? "Po ngarkohen…" : "Ngarko rastet demo nga SEMS"}
          </button>
        )}
      </div>

      {error && <div className="alert alert-bad">{error}</div>}

      {seedResults && (
        <div className="card">
          <h3>Rezultati i ngarkimit nga SEMS</h3>
          <ul className="list small">
            {seedResults.map((r) => (
              <li key={r.semsRef}>
                <strong>{r.name}</strong> <span className="mono muted">{r.semsRef}</span> · {SEED_STATUS[r.status]}
                {r.diplomaNumber && <span className="mono"> · {r.diplomaNumber}</span>}
                {r.errors && r.errors.length > 0 && <div className="muted">{r.errors.join("; ")}</div>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {queue && waiting > 0 && (
        <div className="alert alert-info">
          Keni <strong>{waiting}</strong> {waiting === 1 ? "rast që pret" : "raste që presin"} veprimin tuaj ({CASE_STATUS[queue].label}).{" "}
          <button className="tab" onClick={() => setTab(queue)}>
            Shfaq
          </button>
        </div>
      )}

      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={`tab${tab === t ? " active" : ""}`} onClick={() => setTab(t)}>
            {t === "all" ? "Të gjitha" : CASE_STATUS[t].label}
            <span className="count">{count(t)}</span>
          </button>
        ))}
      </div>

      <div className="card table-wrap">
        {all === null && !error ? (
          <p className="empty">Po ngarkohen rastet…</p>
        ) : shown.length === 0 ? (
          <p className="empty">
            Nuk ka raste{tab !== "all" && <> me statusin «{CASE_STATUS[tab].label}»</>}.
            {canSeed && rows.length === 0 && <> Provoni butonin «Ngarko rastet demo nga SEMS».</>}
          </p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Nr. i diplomës</th>
                <th>Studenti</th>
                <th>Programi</th>
                <th>Diplomuar më</th>
                <th>Statusi</th>
                <th>Ndryshuar më</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} onClick={() => navigate(`/staf/diploma/${r.id}`)}>
                  <td className="mono">{r.diplomaNumber}</td>
                  <td>
                    {r.name}
                    <div className="muted small">ID {r.studentId}</div>
                  </td>
                  <td>
                    {r.programme}
                    {r.level && <div className="muted small">{r.level}</div>}
                  </td>
                  <td>{formatDate(r.completionDate)}</td>
                  <td>
                    <StatusBadge status={r.status} />
                  </td>
                  <td>{formatDate(r.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
