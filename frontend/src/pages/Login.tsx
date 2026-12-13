import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { ROLE } from "../labels";
import "./pages.css";

interface DemoAccount {
  email: string;
  fullName: string;
  role: string;
}

export function Login() {
  const { user, loading, login, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/staf";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);

  useEffect(() => {
    api<{ accounts: DemoAccount[] }>("/api/auth/demo-accounts").then(
      (r) => setDemoAccounts(r.accounts),
      () => undefined,
    );
  }, []);

  if (loading) return <div className="card muted">Po kontrollohet sesioni…</div>;

  // Already signed in and sent here by RequireUser: go straight back.
  if (user && location.state) return <Navigate to={from} replace />;

  if (user) {
    return (
      <section className="card login-wrap">
        <h1>Jeni brenda</h1>
        <p>
          {user.fullName} · {ROLE[user.role] ?? user.role}
        </p>
        <div className="actions">
          <button className="btn btn-primary" onClick={() => navigate("/staf")}>
            Paneli i stafit
          </button>
          <button className="btn btn-ghost" style={{ width: "auto" }} onClick={() => void logout()}>
            Dil
          </button>
        </div>
      </section>
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap grid grid-2">
      <form className="card" onSubmit={submit}>
        <h1>Hyrja e stafit</h1>
        <p className="muted small">Vetëm për referentët, dekanët, rektorin dhe administratorin. Verifikimi i diplomës nuk kërkon llogari.</p>
        {error && <div className="alert alert-bad">{error}</div>}
        <label className="field">
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        </label>
        <label className="field">
          Fjalëkalimi
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? "Po hyhet…" : "Hyr"}
        </button>
      </form>

      {demoAccounts.length > 0 && (
        <div className="card">
          <h3>Llogaritë demo</h3>
          <p className="muted small">
            Zgjidhni një rol për ta plotësuar email-in. Fjalëkalimi demo është te skedari <code>.env</code>, si <code>DEMO_PASSWORD</code>.
          </p>
          {demoAccounts.map((a) => (
            <button key={a.email} type="button" className="btn btn-ghost" onClick={() => setEmail(a.email)}>
              <span>
                {ROLE[a.role] ?? a.role} · {a.fullName}
              </span>
              <span className="muted small">{a.email}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
