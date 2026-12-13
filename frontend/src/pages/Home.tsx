import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import "./pages.css";

export function Home() {
  const { user } = useAuth();
  return (
    <>
      <section className="hero">
        <h1>Diploma digjitale që verifikohen në pak sekonda</h1>
        <p>
          Sistemi i lëshon diplomat e universitetit si kredenciale të verifikueshme (W3C VC 2.0), të vulosura elektronikisht dhe të
          regjistruara në një blockchain privat të konsorciumit. Kushdo mund ta verifikojë një diplomë pa llogari dhe pa i besuar
          verbërisht një serveri të vetëm.
        </p>
        <div className="actions">
          <Link to="/verifiko" className="btn btn-light">
            Verifiko një diplomë
          </Link>
          <Link to={user ? "/staf" : "/hyr"} className="btn btn-light">
            {user ? "Paneli i stafit" : "Hyrja e stafit"}
          </Link>
          <Link to="/rrjeti" className="btn btn-light">
            Shiko rrjetin
          </Link>
        </div>
      </section>

      <div className="grid grid-3 section">
        <div className="card">
          <div className="step-num">1</div>
          <h3>Lëshimi</h3>
          <p className="muted">
            Të dhënat e studentit vijnë nga SEMS. Referenti e përgatit dosjen, dekani dhe rektori e miratojnë me radhë.
          </p>
        </div>
        <div className="card">
          <div className="step-num">2</div>
          <h3>Vula dhe regjistrimi</h3>
          <p className="muted">
            Diploma vuloset me çelësin P-256 të universitetit (ecdsa-jcs-2019). Gjurma SHA-256 e saj regjistrohet te kontrata
            CredentialRegistry, në një rrjet Hyperledger Besu me 4 validatorë (QBFT).
          </p>
        </div>
        <div className="card">
          <div className="step-num">3</div>
          <h3>Verifikimi</h3>
          <p className="muted">
            Kodi QR në diplomë e hap portalin e verifikimit. Shfletuesi rillogarit gjurmën, lexon kontratat dhe kontrollon vulën me
            çelësin publik që institucioni e ka regjistruar në zinxhir.
          </p>
        </div>
      </div>

      <div className="card">
        <h3>Çka ruhet në blockchain?</h3>
        <p className="muted" style={{ marginBottom: 0 }}>
          Vetëm gjurma kriptografike e diplomës, institucioni, llogaria lëshuese, koha dhe statusi. Asnjë e dhënë personale nuk shkon në
          zinxhir: emri, notat dhe të dhënat e tjera mbeten te diplomuesi dhe në bazën e enkriptuar të universitetit.
        </p>
      </div>
    </>
  );
}
