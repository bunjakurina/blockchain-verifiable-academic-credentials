import { Suspense } from "react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { useAuth } from "../auth";
import { ROLE } from "../labels";

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="app">
      <header className="topbar">
        <div className="container">
          <NavLink to="/" className="brand">
            <img src="/favicon.svg" alt="" />
            <div>
              KADIS
              <small>Diploma digjitale · Universiteti i Prishtinës</small>
            </div>
          </NavLink>
          <nav className="nav">
            <NavLink to="/verifiko">Verifiko</NavLink>
            <NavLink to="/rrjeti">Rrjeti blockchain</NavLink>
            <NavLink to="/web3">MetaMask</NavLink>
            {user && <NavLink to="/staf" end>Diplomat</NavLink>}
            {user && (user.role === "admin" || user.role === "rector") && <NavLink to="/staf/auditimi">Auditimi</NavLink>}
          </nav>
          <div className="userbox">
            {user ? (
              <>
                <div className="who">
                  {user.fullName}
                  <span>{ROLE[user.role]}</span>
                </div>
                <button
                  className="btn btn-light btn-sm"
                  onClick={async () => {
                    await logout();
                    navigate("/");
                  }}
                >
                  Dil
                </button>
              </>
            ) : (
              <NavLink to="/hyr" className="btn btn-light btn-sm">
                Hyrja e stafit
              </NavLink>
            )}
          </div>
        </div>
      </header>
      <main className="container">
        <Suspense fallback={<div className="card center muted">Po ngarkohet…</div>}>
          <Outlet />
        </Suspense>
      </main>
      <footer className="footer">
        <div className="container">
          <span>KADIS · Kosovo Academic Diploma Information System · version demo me të dhëna fiktive</span>
          <span>W3C VC 2.0 · ecdsa-jcs-2019 · Hyperledger Besu (QBFT)</span>
        </div>
      </footer>
    </div>
  );
}
