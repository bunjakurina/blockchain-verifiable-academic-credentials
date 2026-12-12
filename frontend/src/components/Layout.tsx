import { Suspense } from "react";
import { NavLink, Outlet } from "react-router-dom";

export function Layout() {
  return (
    <div className="app">
      <header className="topbar">
        <div className="container topbar-inner">
          <NavLink to="/" className="brand">
            <img src="/favicon.svg" alt="" width={30} height={30} />
            <span>
              Diploma të verifikueshme
              <small>Universiteti Demo i Prishtinës</small>
            </span>
          </NavLink>
          <nav className="nav">
            <NavLink to="/verifiko">Verifiko</NavLink>
            <NavLink to="/rrjeti">Rrjeti</NavLink>
            <NavLink to="/staf" end>
              Diplomat
            </NavLink>
            <NavLink to="/staf/auditimi">Auditimi</NavLink>
          </nav>
          <NavLink to="/hyr" className="btn btn-light">
            Hyrja e stafit
          </NavLink>
        </div>
      </header>
      <main className="container main">
        <Suspense fallback={<div className="card muted">Po ngarkohet…</div>}>
          <Outlet />
        </Suspense>
      </main>
      <footer className="footer">
        <div className="container footer-inner">
          <span>Version demo me të dhëna fiktive</span>
          <span>W3C VC 2.0 · ecdsa-jcs-2019 · Hyperledger Besu QBFT</span>
        </div>
      </footer>
    </div>
  );
}
