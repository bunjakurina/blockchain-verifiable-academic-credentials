import { StrictMode, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes } from "react-router";
import { AuthProvider, RequireUser } from "./auth";
import { Layout } from "./components/Layout";
import { Home } from "./pages/Home";
import "./styles.css";

// Each page is its own chunk: a phone that opens a QR link loads only the verifier,
// and the PDF reader (pdf-lib) and the staff panel load only when they are used.
const VerifyLink = lazy(() => import("./pages/VerifyLink").then((m) => ({ default: m.VerifyLink })));
const VerifyUpload = lazy(() => import("./pages/VerifyUpload").then((m) => ({ default: m.VerifyUpload })));
const Network = lazy(() => import("./pages/Network").then((m) => ({ default: m.Network })));
const Login = lazy(() => import("./pages/Login").then((m) => ({ default: m.Login })));
const Dashboard = lazy(() => import("./pages/Dashboard").then((m) => ({ default: m.Dashboard })));
const DiplomaDetail = lazy(() => import("./pages/DiplomaDetail").then((m) => ({ default: m.DiplomaDetail })));
const Web3 = lazy(() => import("./pages/Web3").then((m) => ({ default: m.Web3 })));
const Audit = lazy(() => import("./pages/Audit").then((m) => ({ default: m.Audit })));

function NotFound() {
  return (
    <div className="card center">
      <h2>Faqja nuk u gjet</h2>
      <Link to="/">Kthehu në fillim</Link>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="v/:copyId" element={<VerifyLink />} />
            <Route path="verifiko" element={<VerifyUpload />} />
            <Route path="rrjeti" element={<Network />} />
            <Route path="web3" element={<Web3 />} />
            <Route path="hyr" element={<Login />} />
            <Route
              path="staf"
              element={
                <RequireUser>
                  <Dashboard />
                </RequireUser>
              }
            />
            <Route
              path="staf/diploma/:id"
              element={
                <RequireUser>
                  <DiplomaDetail />
                </RequireUser>
              }
            />
            <Route
              path="staf/auditimi"
              element={
                <RequireUser roles={["admin", "rector"]}>
                  <Audit />
                </RequireUser>
              }
            />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  </StrictMode>,
);
