import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { getPublicConfig, type PublicConfig } from "../api";
import { useAuth } from "../auth";
import { ROLE } from "../labels";

export function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [config, setConfig] = useState<PublicConfig | null>(null);

  useEffect(() => {
    getPublicConfig().then(setConfig, () => undefined);
  }, []);

  if (user) return <Navigate to={(location.state as { from?: string } | null)?.from ?? "/staf"} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      navigate((location.state as { from?: string } | null)?.from ?? "/staf", { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap grid grid-2">
      <form className="card" onSubmit={submit}>
        <h2>Hyrja e stafit</h2>
        <p className="muted small">Në prodhim: hyrje e njëjtë (SSO) e universitetit me verifikim në dy hapa për dekanin dhe rektorin.</p>
        {error && <div className="alert alert-bad">{error}</div>}
        <label className="field">
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        </label>
        <label className="field">
          Fjalëkalimi
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? "Duke hyrë…" : "Hyr"}
        </button>
      </form>
      {config?.demoMode && (
        <div className="card demo-accounts">
          <h3>Llogaritë demo</h3>
          <p className="muted small">
            Zgjidhni një rol për ta plotësuar email-in. Fjalëkalimi demo është te skedari <code>.env</code>, si <code>KADIS_DEMO_PASSWORD</code>.
          </p>
          {config.demoAccounts.map((a) => (
            <button key={a.email} type="button" className="btn btn-ghost" onClick={() => setEmail(a.email)}>
              <span>{ROLE[a.role] ?? a.role}</span>
              <span className="muted small">{a.email}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
