// Staff session in the browser. Owner: Rinor.
// The session lives in an httpOnly cookie set by the backend; this only asks who is signed in.

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { ApiError, api } from "./api";

export type Role = "referent" | "dean" | "rector" | "admin";

export interface User {
  id: number;
  email: string;
  fullName: string;
  role: Role;
  facultyCode: string | null;
}

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    api<{ user: User }>("/api/auth/me")
      .then((r) => alive && setUser(r.user))
      .catch((e) => {
        // 401 simply means nobody is signed in.
        if (alive && !(e instanceof ApiError && e.status === 401)) console.warn(e);
        if (alive) setUser(null);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const r = await api<{ user: User }>("/api/auth/login", { body: { email, password } });
    setUser(r.user);
    return r.user;
  }, []);

  const logout = useCallback(async () => {
    await api("/api/auth/logout", { body: {} }).catch(() => undefined);
    setUser(null);
  }, []);

  return <AuthContext.Provider value={{ user, loading, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth duhet të përdoret brenda AuthProvider");
  return ctx;
}

/** Shows its children only to a signed-in user (with one of `roles`, when given). */
export function RequireUser({ children, roles }: { children: ReactNode; roles?: Role[] }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="card muted">Po kontrollohet sesioni…</div>;
  if (!user) return <Navigate to="/hyr" state={{ from: location.pathname }} replace />;
  if (roles && !roles.includes(user.role)) {
    return (
      <section className="card">
        <h1>Nuk keni qasje</h1>
        <p className="muted">Kjo faqe nuk është e hapur për rolin tuaj.</p>
      </section>
    );
  }
  return <>{children}</>;
}
