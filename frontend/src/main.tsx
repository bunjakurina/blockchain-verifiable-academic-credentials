import { StrictMode, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./auth";
import { Layout } from "./components/Layout";
import { Home } from "./pages/Home";
import "./styles.css";

// Each page is its own chunk, so a phone that opens a QR link loads only the verifier.
const Login = lazy(() => import("./pages/Login").then((m) => ({ default: m.Login })));
const Network = lazy(() => import("./pages/Network").then((m) => ({ default: m.Network })));
const Dashboard = lazy(() => import("./pages/Dashboard").then((m) => ({ default: m.Dashboard })));
const DiplomaDetail = lazy(() => import("./pages/DiplomaDetail").then((m) => ({ default: m.DiplomaDetail })));
const VerifyLink = lazy(() => import("./pages/VerifyLink").then((m) => ({ default: m.VerifyLink })));
const VerifyUpload = lazy(() => import("./pages/VerifyUpload").then((m) => ({ default: m.VerifyUpload })));
const Audit = lazy(() => import("./pages/Audit").then((m) => ({ default: m.Audit })));
const VerificationHistory = lazy(() =>
  import("./pages/VerificationHistory").then((m) => ({ default: m.VerificationHistory })),
);

function NotFound() {
  return (
    <section className="card">
      <h1>Faqja nuk u gjet</h1>
      <Link to="/">Kthehu në ballinë</Link>
    </section>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
      <Routes>
        <Route element={<Layout />}>
          {/* Rinor */}
          <Route index element={<Home />} />
          <Route path="hyr" element={<Login />} />
          <Route path="rrjeti" element={<Network />} />
          {/* Rina */}
          <Route path="staf" element={<Dashboard />} />
          <Route path="staf/diploma/:id" element={<DiplomaDetail />} />
          {/* Shefket */}
          <Route path="v/:copyId" element={<VerifyLink />} />
          <Route path="verifiko" element={<VerifyUpload />} />
          <Route path="staf/auditimi" element={<Audit />} />
          <Route path="verifikimet/:credentialId" element={<VerificationHistory />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
